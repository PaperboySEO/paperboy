// `paperboy check` on this machine: read the draft (or the page), read every page it links, and look for each linked
// sentence and its numbers in the page it links to. No model, no server, no key, and no judgment of meaning.
import { readFileSync, statSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { ruleChecks } from '../../../engine/src/lib/quality/rules';
import { CALC, sameUrl, sentences, type Sentence } from '../../../engine/src/lib/quality/text';
import { NO_EDITORIAL, type QualitySource } from '../../../engine/src/lib/quality/types';
import type { Context } from '../context.js';
import { CliError } from '../errors.js';
import { clean } from './clean.js';
import { SourceIndex, type Comparison } from './compare.js';
import { MAX_LINE, prepareDraft } from './draft.js';
import { htmlToMarkdown, htmlToText, pageTitle, wholePageText } from './html.js';
import { extractNumbers } from './numbers.js';
import { FetchProblem, MAX_BYTES, fetchTransport, safeGet, type FetchPolicy } from './safe-fetch.js';

export const MAX_SOURCES = 20;
/** What counts as a number for a sentence with no link of its own (words like "first", a month name or GPT-4 do not). */
const NUMERIC_KINDS = new Set(['num', 'pct', 'pp', 'bps', 'money', 'range', 'ratio', 'fy', 'decade', 'amb', 'frac']);
export const FULL_CHECK_URL = 'https://paperboyseo.com/?utm_source=cli';

export type LocalStatus = 'found' | 'not_in_source' | 'check_by_hand' | 'could_not_read' | 'not_checked' | 'no_source' | 'banned_claim' | 'unlinked';

export interface LocalClaim {
  claim: string;
  status: LocalStatus;
  source?: string;
  note?: string;
  /** The closest sentence of the source, shortened. */
  closest_source_sentence?: string;
}

export interface SourceRead {
  url: string;
  read: boolean;
  reason?: string;
}

const LIMITS_LINES = [
  'This check runs on your machine with no model and no account. It looks for each linked sentence in one sentence of the page',
  'it links to, and shows you that sentence. FOUND IN SOURCE needs the same words and the same numbers. A reworded sentence is',
  'CHECK BY HAND: you compare the two. It says nothing about the meaning or the context around that sentence, or whether the source is right.',
  'It cannot read pages that need JavaScript or a login.',
  `The full check, and the writing: ${FULL_CHECK_URL}`,
];
export const LIMITS_NOTE = LIMITS_LINES.join(' ');

const LABEL: Record<LocalStatus, string> = {
  found: 'FOUND IN SOURCE',
  not_in_source: 'NOT IN SOURCE',
  check_by_hand: 'CHECK BY HAND',
  could_not_read: 'COULD NOT READ SOURCE',
  not_checked: 'NOT CHECKED',
  no_source: 'NUMBER WITHOUT SOURCE',
  banned_claim: 'BANNED CLAIM',
  unlinked: 'NO LINK (NOTE)',
};

/** Statuses for a sentence that is checked against a link. Only these count in "n of n linked sentences". */
const CITED: LocalStatus[] = ['found', 'not_in_source', 'check_by_hand', 'could_not_read', 'not_checked'];
/** Everything except a found sentence and a note about an unlinked claim keeps the result at HOLD. */
const BLOCKING: LocalStatus[] = ['not_in_source', 'check_by_hand', 'could_not_read', 'not_checked', 'no_source', 'banned_claim'];

const hostOf = (u: string): string => {
  try {
    return new URL(u).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return '';
  }
};

function readLocalFile(path: string, what: string): string {
  try {
    if (statSync(path).size > MAX_BYTES) throw new CliError('file_error', `The ${what} "${path}" is larger than 3 MB.`);
    return readFileSync(path, 'utf8');
  } catch (err) {
    if (err instanceof CliError) throw err;
    const reason = err instanceof Error && 'code' in err ? String((err as NodeJS.ErrnoException).code) : 'unreadable';
    throw new CliError('file_error', `Could not read ${what} "${path}" (${reason}).`);
  }
}

function policyOf(ctx: Context): FetchPolicy {
  const policy: FetchPolicy = {};
  if (ctx.deps.fetch) policy.transport = fetchTransport(ctx.deps.fetch);
  if (ctx.deps.resolve) policy.resolve = ctx.deps.resolve;
  else if (!ctx.deps.fetch) policy.resolve = async (host) => (await lookup(host, { all: true, verbatim: true })).map((a) => a.address);
  return policy;
}

/** Reads one cited page into plain text. Anything short of a real read is a reason, never a pass. */
async function readSource(url: string, policy: FetchPolicy): Promise<QualitySource & { read: boolean; reason?: string }> {
  try {
    const page = await safeGet(url, policy);
    const isHtml = /html|xml/.test(page.contentType) || /^\s*<(!doctype|html)/i.test(page.text);
    let text = isHtml ? htmlToText(page.text, page.finalUrl) : page.text;
    if (text.length < 200 && isHtml) text = wholePageText(page.text, page.finalUrl);
    if (text.trim().length < 200) return { url, text: '', read: false, reason: 'the page has almost no readable text (it may need JavaScript or a login)' };
    return { url, text, read: true, ...(isHtml ? { title: pageTitle(page.text) } : {}) };
  } catch (err) {
    return { url, text: '', read: false, reason: err instanceof FetchProblem ? err.message : 'could not be read' };
  }
}

async function mapLimit<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array<R>(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (let i = next++; i < items.length; i = next++) out[i] = await fn(items[i] as T);
  }));
  return out;
}

function renderSentence(text: string, max = 200): string {
  const s = clean(text.replace(/\s+/g, ' ').trim());
  return s.length > max ? `${s.slice(0, max - 3)}...` : s;
}

export async function localCheck(ctx: Context): Promise<number> {
  const { out, flags } = ctx;
  const target = ctx.args[0] as string;
  const isUrl = /^https?:\/\//i.test(target);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(target) && !isUrl) throw new CliError('usage', 'Only http and https addresses can be checked, or a markdown file.');
  const policy = policyOf(ctx);

  let markdown: string;
  let title = '';
  let ownHost = '';
  if (isUrl) {
    try {
      const page = await safeGet(target, policy);
      markdown = htmlToMarkdown(page.text, page.finalUrl);
      title = pageTitle(page.text);
      ownHost = hostOf(page.finalUrl);
    } catch (err) {
      throw new CliError('fetch_failed', `Could not read ${clean(target)}: ${err instanceof FetchProblem ? err.message : 'unknown problem'}.`);
    }
  } else {
    const raw = readLocalFile(target, 'file');
    markdown = /\.html?$/i.test(target) ? htmlToMarkdown(raw, 'https://draft.invalid/') : raw;
    title = /^#\s+(.+)$/m.exec(markdown)?.[1]?.trim() ?? target;
  }
  const bannedClaims = flags.banned ? readLocalFile(flags.banned, 'banned claims file').split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== '' && !l.startsWith('#')) : [];

  const prepared = prepareDraft(markdown);
  const list = sentences(prepared.markdown);
  const externalLinks = (x: Sentence): string[] => x.links.filter((u) => !ownHost || hostOf(u) !== ownHost);
  const wanted = [...new Set(list.flatMap(externalLinks))];
  const picked = wanted.slice(0, MAX_SOURCES);
  const unreadable = new Map<string, string>();
  const skipped = wanted.slice(MAX_SOURCES);
  for (const u of skipped) unreadable.set(u, `not read: more than ${MAX_SOURCES} sources in one run`);

  const read = await mapLimit(picked, 4, (u) => readSource(u, policy));
  for (const r of read) if (!r.read) unreadable.set(r.url, r.reason ?? 'could not be read');
  const usable: QualitySource[] = read.filter((r) => r.read).map((r) => ({ url: r.url, text: r.text, ...(r.title ? { title: r.title } : {}) }));
  const indexes = new Map<string, SourceIndex>();
  for (const u of usable) indexes.set(u.url, new SourceIndex(u.url, u.text));

  // Rule results that are not about a link: numbers with no source, notes about unlinked claims, banned claims.
  const rules = ruleChecks({
    article: { title: title || 'Untitled', bodyMarkdown: prepared.markdown },
    sources: usable,
    ownHosts: ownHost ? [ownHost] : [],
    bannedClaims,
  }, list);
  void NO_EDITORIAL;
  const clip = (t: string): string => (t.length > 220 ? `${t.slice(0, 219)}\u2026` : t);
  const engineFor = new Map<string, { status: LocalStatus; note: string }>();
  for (const i of rules.unsourced) engineFor.set(i.quote, { status: 'unlinked', note: i.problem });
  for (const i of rules.stats) if (!i.sourceUrl) engineFor.set(i.quote, { status: 'no_source', note: i.problem });

  const claims: LocalClaim[] = [];
  const judge = (s: Sentence, urls: string[], prefix = ''): void => {
    const claim = s.text.length > 240 ? `${s.text.slice(0, 239)}\u2026` : s.text;
    const comps: Comparison[] = [];
    const dead: string[] = [];
    for (const u of urls) {
      const idx = [...indexes.entries()].find(([k]) => sameUrl(k, u))?.[1];
      if (idx) comps.push(idx.compare(s.text, [...s.raw.matchAll(/\[([^\[\]]*)\]\(/g)].map((m) => m[1]).join('\n')));
      else dead.push(u);
    }
    // An unreadable link among the links is COULD NOT READ SOURCE, even when another link matched.
    if (dead.length) {
      const d = dead[0] as string;
      const why = unreadable.get(d) ?? 'could not be read';
      const shown = comps.find((c) => c.closest);
      claims.push({ claim, status: 'could_not_read', source: d, note: `${prefix}${urls.length > 1 ? `Of ${urls.length} linked sources, one could not be read (${clean(d)}): ` : ''}${why}`, ...(shown?.closest ? { closest_source_sentence: shown.closest } : {}) });
      return;
    }
    const failing = comps.filter((c) => c.outcome !== 'found');
    if (!failing.length) {
      const first = comps[0] as Comparison;
      claims.push({ claim, status: 'found', source: first.source, ...(prefix.trim() ? { note: prefix.trim() } : {}), ...(first.closest ? { closest_source_sentence: first.closest } : {}) });
      return;
    }
    // Several links: FOUND only when every linked source supports the sentence on its own.
    const worst = failing.find((c) => c.outcome === 'check_by_hand') ?? (failing[0] as Comparison);
    const allNot = comps.every((c) => c.outcome === 'not_in_source');
    const status: LocalStatus = allNot ? 'not_in_source' : 'check_by_hand';
    const some = comps.length > 1 && failing.length < comps.length;
    const lead = comps.length > 1 ? (some ? `${comps.length - failing.length} of ${comps.length} linked sources support this sentence, but ${clean(worst.source)} does not. ` : `None of the ${comps.length} linked sources support this sentence. `) : '';
    const note = [prefix.trim(), lead.trim(), ...worst.reasons].filter(Boolean).join(' ');
    claims.push({ claim, status, source: worst.source, ...(note ? { note } : {}), ...(worst.closest ? { closest_source_sentence: worst.closest } : {}) });
  };

  for (const s of list) {
    const own = externalLinks(s);
    if (own.length) { judge(s, [...new Set(own)]); continue; }
    const hasNumber = extractNumbers(s.text).numbers.some((f) => NUMERIC_KINDS.has(f.kind)) || extractNumbers(s.text).dates.length > 0;
    if (hasNumber && !s.isOpinion && !s.isExample && !CALC.test(s.text)) {
      // A number in a paragraph (or list or table) whose link stands on another sentence is checked against that link.
      const near = [...new Set([...list.filter((x) => x.para === s.para).flatMap(externalLinks), ...s.leadLinks.filter((u) => !ownHost || hostOf(u) !== ownHost)])];
      if (near.length) { judge(s, near, 'No link of its own: checked against the link in the same paragraph. '); continue; }
    }
    const e = engineFor.get(clip(s.text));
    if (e) claims.push({ claim: s.text.length > 240 ? `${s.text.slice(0, 239)}\u2026` : s.text, status: e.status, note: e.note });
  }
  for (const i of rules.banned) claims.push({ claim: i.quote, status: 'banned_claim', note: i.problem });
  for (const l of prepared.skippedLines) {
    claims.push({ claim: l.head, status: 'not_checked', note: `Line ${l.line} is longer than ${MAX_LINE} characters, so it was not read.` });
  }

  const cited = claims.filter((c) => CITED.includes(c.status));
  const found = claims.filter((c) => c.status === 'found').length;
  const pass = cited.length > 0 && !claims.some((c) => BLOCKING.includes(c.status));
  const sources: SourceRead[] = [
    ...read.map((r) => ({ url: r.url, read: r.read, ...(r.reason ? { reason: r.reason } : {}) })),
    ...skipped.map((url) => ({ url, read: false, reason: unreadable.get(url) as string })),
  ];
  const data = {
    mode: 'local',
    model_used: false,
    verdict: pass ? 'NOTHING FLAGGED' : 'HOLD',
    pass,
    target: isUrl ? target : title,
    claims_total: cited.length,
    claims_found: found,
    checks: claims.map((c) => ({ ...c, claim: clean(c.claim), ...(c.note ? { note: clean(c.note) } : {}), ...(c.closest_source_sentence ? { closest_source_sentence: clean(c.closest_source_sentence) } : {}) })),
    sources: sources.map((x) => ({ ...x, url: clean(x.url), ...(x.reason ? { reason: clean(x.reason) } : {}) })),
    note: LIMITS_NOTE,
  };

  out.result('check', data, () => {
    const s = out.style;
    out.line(`${s.bold('Paperboy check')} ${s.dim('(local, no model)')}: ${clean(target)}`);
    if (flags.sources) out.line(s.dim('Note: --sources is only used by the full check, so it was ignored here.'));
    out.line(`Read ${sources.filter((x) => x.read).length} of ${sources.length} linked source${sources.length === 1 ? '' : 's'}.`);
    if (prepared.codeBlocks) out.line(s.dim(`Skipped ${prepared.codeBlocks} fenced code block${prepared.codeBlocks === 1 ? '' : 's'}.`));
    out.line();
    const colour = (st: LocalStatus, label: string): string => (st === 'found' ? s.green(label) : st === 'not_in_source' || st === 'banned_claim' || st === 'no_source' ? s.red(label) : s.yellow(label));
    const pad = ' '.repeat(23);
    for (const c of claims) {
      out.line(`  ${colour(c.status, LABEL[c.status].padEnd(21))} ${renderSentence(c.claim)}`);
      if (c.closest_source_sentence) out.line(s.dim(`  ${pad}source says: "${clean(c.closest_source_sentence)}"`));
      const detail = [c.note ? clean(c.note) : undefined, c.source ? `source: ${clean(c.source)}` : undefined].filter(Boolean).join(' | ');
      if (detail && !(c.status === 'found' && !c.note)) out.line(s.dim(`  ${pad}${detail}`));
      else if (c.source) out.line(s.dim(`  ${pad}source: ${clean(c.source)}`));
    }
    if (claims.length === 0) out.line('  No sentence with a link was found, so there was nothing to compare.');
    out.line();
    out.line(pass
      ? `${s.green('NOTHING FLAGGED')}: ${found} of ${cited.length} linked sentences were found in their source.`
      : `${s.red('HOLD')}: ${cited.length === 0 ? 'nothing with a link could be compared.' : `${found} of ${cited.length} linked sentences were found in their source. The rest need a look.`}`);
    out.line(s.dim('FOUND IN SOURCE means a sentence on the page says it in the same words and with the same numbers. It does not mean the source is right.'));
    out.line();
    for (const l of LIMITS_LINES) out.line(s.dim(l));
  });
  return pass ? 0 : 1;
}
