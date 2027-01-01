// `paperboy check` with no account: read the draft (or the page), read every source it links, and run the open rule
// checks from packages/engine on this machine. No model, no server, no key.
import { readFileSync, statSync } from 'node:fs';
import { lookup } from 'node:dns/promises';
import { checkArticleLocal } from '../../../engine/src/lib/quality/local';
import { verdictToChecks, type ClaimCheck } from '../../../engine/src/lib/quality/claims';
import { sentences } from '../../../engine/src/lib/quality/text';
import type { QualitySource, Verdict } from '../../../engine/src/lib/quality/types';
import type { Context } from '../context.js';
import { CliError } from '../errors.js';
import { clean } from './clean.js';
import { htmlToMarkdown, htmlToText, pageTitle, wholePageText } from './html.js';
import { FetchProblem, MAX_BYTES, fetchTransport, safeGet, type FetchPolicy } from './safe-fetch.js';

export const MAX_SOURCES = 20;
export const FULL_CHECK_URL = 'https://paperboyseo.com/?utm_source=cli';

export type LocalStatus = 'verified' | 'mismatch' | 'could_not_read' | 'weak_match' | 'no_source' | 'banned_claim' | 'unlinked';

export interface LocalClaim {
  claim: string;
  status: LocalStatus;
  source?: string;
  note?: string;
}

export interface SourceRead {
  url: string;
  read: boolean;
  reason?: string;
}

const LIMITS_LINES = [
  'This is the rule check, run on your machine with no model and no account. It looks numbers up',
  'in the pages you link and compares key words. It cannot judge meaning or tone, so a source can',
  'share the words and still disagree, and it cannot read pages that need JavaScript or a login.',
  `The full check, and the writing: ${FULL_CHECK_URL}`,
];
export const LIMITS_NOTE = LIMITS_LINES.join(' ');

const LABEL: Record<LocalStatus, string> = {
  verified: 'VERIFIED',
  mismatch: 'MISMATCH',
  could_not_read: 'COULD NOT READ SOURCE',
  weak_match: 'WEAK MATCH',
  no_source: 'NUMBER WITHOUT SOURCE',
  banned_claim: 'BANNED CLAIM',
  unlinked: 'NO LINK (NOTE)',
};

/** Statuses for a sentence that cites a source. Only these count toward "N of M verified". */
const CITED: LocalStatus[] = ['verified', 'mismatch', 'could_not_read', 'weak_match'];
/** Statuses that keep the result at HOLD. A note about an unlinked claim does not. */
const BLOCKING: LocalStatus[] = ['mismatch', 'could_not_read', 'weak_match', 'no_source', 'banned_claim'];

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

function withoutNoise(v: Verdict): Verdict {
  // House style and voice are not fact checks, and this check has no customer voice to compare with.
  return { ...v, checks: v.checks.filter((c) => c.id !== 'house_style' && c.id !== 'voice_drift') };
}

/** Maps the engine's claim checks to what this command prints. A source that was not read is never VERIFIED. */
export function toLocalClaims(checks: ClaimCheck[], ownHost: string, unreadable: Map<string, string>): LocalClaim[] {
  const out: LocalClaim[] = [];
  for (const c of checks) {
    const item = (status: LocalStatus, note?: string): void => {
      out.push({ claim: c.claim, status, ...(c.source ? { source: c.source } : {}), ...(note ? { note } : {}) });
    };
    if (c.source && unreadable.has(c.source) && c.status !== 'mismatch') {
      item('could_not_read', unreadable.get(c.source));
    } else if (c.status === 'verified') {
      if (!c.source) {
        if (c.note) item('unlinked', c.note);
        continue; // a plain sentence nothing cites
      }
      if (ownHost && hostOf(c.source) === ownHost) continue; // a link to the page's own site is not a citation
      if (c.note?.startsWith('The source only partly supports this.')) item('weak_match', c.note);
      else item('verified');
    } else if (c.status === 'mismatch') {
      item('mismatch', c.note);
    } else if (c.status === 'unsupported') {
      item('no_source', c.note);
    } else if (c.note?.includes('banned')) {
      item('banned_claim', c.note);
    } else {
      item('mismatch', c.note);
    }
  }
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

  const list = sentences(markdown);
  const wanted = [...new Set(list.flatMap((s) => s.links))].filter((u) => !ownHost || hostOf(u) !== ownHost);
  const picked = wanted.slice(0, MAX_SOURCES);
  const unreadable = new Map<string, string>();
  const skipped = wanted.slice(MAX_SOURCES);
  for (const u of skipped) unreadable.set(u, `not read: more than ${MAX_SOURCES} sources in one run`);

  const read = await mapLimit(picked, 4, (u) => readSource(u, policy));
  for (const r of read) if (!r.read) unreadable.set(r.url, r.reason ?? 'could not be read');
  const usable: QualitySource[] = read.filter((r) => r.read).map((r) => ({ url: r.url, text: r.text, ...(r.title ? { title: r.title } : {}) }));

  const verdict = withoutNoise(checkArticleLocal({
    article: { title: title || 'Untitled', bodyMarkdown: markdown },
    sources: usable,
    ownHosts: ownHost ? [ownHost] : [],
    bannedClaims,
  }));
  const claims = toLocalClaims(verdictToChecks(verdict, markdown, { unreadable }), ownHost, unreadable);
  const cited = claims.filter((c) => CITED.includes(c.status));
  const verified = claims.filter((c) => c.status === 'verified').length;
  const pass = cited.length > 0 && !claims.some((c) => BLOCKING.includes(c.status));
  const sources: SourceRead[] = [
    ...read.map((r) => ({ url: r.url, read: r.read, ...(r.reason ? { reason: r.reason } : {}) })),
    ...skipped.map((url) => ({ url, read: false, reason: unreadable.get(url) as string })),
  ];
  const data = {
    mode: 'local',
    model_used: false,
    verdict: pass ? 'PASS' : 'HOLD',
    pass,
    target: isUrl ? target : title,
    claims_total: cited.length,
    claims_verified: verified,
    checks: claims.map((c) => ({ ...c, claim: clean(c.claim), ...(c.note ? { note: clean(c.note) } : {}) })),
    sources: sources.map((x) => ({ ...x, url: clean(x.url), ...(x.reason ? { reason: clean(x.reason) } : {}) })),
    note: LIMITS_NOTE,
  };

  out.result('check', data, () => {
    const s = out.style;
    out.line(`${s.bold('Paperboy check')} ${s.dim('(rule check, no model)')}: ${clean(target)}`);
    if (flags.sources) out.line(s.dim('Note: --sources is only used by the full check, so it was ignored here.'));
    out.line(`Read ${sources.filter((x) => x.read).length} of ${sources.length} linked source${sources.length === 1 ? '' : 's'}.`);
    out.line();
    const colour = (st: LocalStatus, label: string): string => (st === 'verified' ? s.green(label) : st === 'mismatch' || st === 'banned_claim' || st === 'no_source' ? s.red(label) : s.yellow(label));
    for (const c of claims) {
      out.line(`  ${colour(c.status, LABEL[c.status].padEnd(21))} ${renderSentence(c.claim)}`);
      const detail = [c.status === 'verified' ? undefined : c.note ? clean(c.note) : undefined, c.source ? `source: ${clean(c.source)}` : undefined].filter(Boolean).join(' | ');
      if (detail) out.line(s.dim(`  ${' '.repeat(21)} ${detail}`));
    }
    if (claims.length === 0) out.line('  No sentence with a link was found, so there was nothing to verify.');
    out.line();
    const why = cited.length === 0 ? 'nothing with a link could be checked' : `${verified} of ${cited.length} linked sentence${cited.length === 1 ? '' : 's'} verified`;
    out.line(`${pass ? s.green('PASS') : s.red('HOLD')}: ${why}`);
    if (claims.some((c) => c.status === 'weak_match')) out.line(s.dim('WEAK MATCH: the source shares only part of the wording. Say it closer to what the source says, or link a closer page.'));
    out.line();
    for (const l of LIMITS_LINES) out.line(s.dim(l));
  });
  return pass ? 0 : 1;
}
