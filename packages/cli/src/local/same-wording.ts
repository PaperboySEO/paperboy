// FOUND IN SOURCE needs the same wording: the claim and one source sentence must become the same list of tokens.
// What may differ: a, an, the; how a figure or unit is written (it is one token: value, kind, unit or currency, from the fact
// reader); punctuation, case and curly quotes; and one "according to <link text>" at the very start or end of the claim.
import { parseDateClaim } from '../../../engine/src/lib/quality/dates';
import { extractFacts } from './numbers.js';

export interface Tok { key: string; shown: string; caps?: boolean }
export interface WordingResult { same: boolean; onlyClaim: string[]; onlySource: string[]; question: boolean }

const MARK = '\uE000';
const DROP = new Set(['a', 'an', 'the']);
// "a" is a word of its own before these (a few is not few), before a figure, and before a single letter.
const KEEP_A = new Set(['few', 'little', 'couple', 'lot', 'number', 'bit', 'level']);
const AMBIGUOUS_M = /(?<![$\u00a3\u20ac\u00a5\w.,])\d+(?:[.,]\d+)*[mM](?![\w])/;
const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const unquote = (s: string): string => s.replace(/[\u2018\u2019\u201B\u2032]/g, "'").replace(/[\u201C\u201D\u201E\u2033]/g, '"');

/** A date is one token whatever way it is written (October 25, Oct. 25, 25 October, 2026-10-25). */
const dateKey = (kind: string, text: string): string | undefined => {
  if (kind !== 'date') return undefined;
  const p = parseDateClaim(text);
  return p ? `date|${p.year ?? ""}|${p.m1}|${p.d1}|${p.m2 ?? ""}|${p.d2 ?? ""}` : `date|${text.toLowerCase().replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, ' ')}`;
};

/** The sentence as ordered tokens: figures are one token each, other words lower-cased, edges stripped, hyphens are separators. */
export function tokens(sentence: string): Tok[] {
  const text = unquote(sentence.normalize('NFKC'));
  const facts = extractFacts(text).facts.slice().sort((a, b) => a.start - b.start);
  let work = '';
  let at = 0;
  const kept: typeof facts = [];
  for (const f of facts) {
    if (f.start < at) continue;
    work += `${text.slice(at, f.start)} ${MARK}${kept.length}${MARK} `;
    kept.push(f);
    at = f.end;
  }
  work += text.slice(at);
  const out: Tok[] = [];
  const pieces = work.split(/[\s\-\u2010-\u2015]+/).filter(Boolean);
  const word = (x: string | undefined): string => (x ?? '').toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
  pieces.forEach((piece, n) => {
    if (piece.startsWith(MARK)) {
      const f = kept[Number(piece.slice(1, -1))];
      if (f) {
        // "+5" is not "5".
        const signed = /(?:^|[\s(])\+\s?$/.test(text.slice(Math.max(0, f.start - 2), f.start));
        out.push({ key: `#${signed ? '+' : ''}${dateKey(f.kind, f.text) ?? f.key}`, shown: (signed ? '+' : '') + f.text.replace(/[\u2013\u2014]/g, '-') });
      }
      return;
    }
    // A separator between the cells of one table row is a token: two cells are not one sentence.
    if (piece === '|') { if (out.length && n < pieces.length - 1) out.push({ key: '|', shown: '|' }); return; }
    const w = word(piece);
    if (!w) return;
    if (DROP.has(w)) {
      if (w === 'the') return;
      const nx = pieces[n + 1] ?? '';
      const nw = word(nx);
      if (!(nx.startsWith(MARK) || KEEP_A.has(nw) || /^\p{L}$/u.test(nw))) return;
    }
    const bare = piece.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '');
    out.push({ key: w, shown: w, ...(/^[A-Z]{2,4}$/.test(bare) ? { caps: true } : {}) });
  });
  return out;
}

const VERB = 'says?|said|reports?|reported|finds?|found';
/** The claim without one attribution of its link text at the very start or very end. */
export function stripAttribution(claim: string, anchorText: string): string {
  const c = claim.trim().replace(/\s+/g, ' ');
  for (const raw of anchorText.split('\n')) {
    const l = raw.trim().replace(/\s+/g, ' ');
    if (l.length < 2) continue;
    const L = esc(l);
    const starts = [`^(?:according to|per)\\s+${L}\\s*[,:;]?\\s+`, `^${L}\\s+(?:${VERB})\\s+(?:that\\s+)?`, `^\\(${L}\\)\\s*[,:]?\\s*`, `^source:\\s*${L}\\s*[,:;.]?\\s+`];
    const ends = [`\\s*[,;:\\u2013\\u2014-]?\\s*(?:${VERB})\\s+${L}\\s*([.!?]?)$`, `\\s*[,;:\\u2013\\u2014-]?\\s*(?:according to|per)\\s+${L}\\s*([.!?]?)$`, `\\s*[,;:]?\\s*${L}\\s+(?:${VERB})\\s*([.!?]?)$`, `\\s*\\(${L}\\)\\s*([.!?]?)$`, `\\s*[(\\[]?source:\\s*${L}[)\\]]?\\s*([.!?]?)$`];
    for (const p of starts) { const re = new RegExp(p, 'i'); if (re.test(c)) return c.replace(re, ''); }
    for (const p of ends) { const re = new RegExp(p, 'i'); if (re.test(c)) return c.replace(re, '$1'); }
  }
  return c;
}

/** Are the claim (minus its attribution) and the source sentence the same words, whole sentence against whole sentence? */
export function sameWording(claim: string, anchorText: string, sourceSentence: string): WordingResult {
  const question = /\?["')\]\u201D\u2019]*\s*$/.test(sourceSentence.trim());
  const a = tokens(stripAttribution(claim, anchorText));
  const b = tokens(sourceSentence);
  const same = !question && a.length === b.length && a.every((t, i) => t.key === (b[i] as Tok).key && !!t.caps === !!(b[i] as Tok).caps) && !AMBIGUOUS_M.test(claim) && !AMBIGUOUS_M.test(sourceSentence);
  const count = new Map<string, number>();
  for (const t of b) count.set(t.key, (count.get(t.key) ?? 0) + 1);
  const onlyClaim: string[] = [];
  for (const t of a) { const n = count.get(t.key) ?? 0; if (n > 0) count.set(t.key, n - 1); else onlyClaim.push(t.shown); }
  const onlySource: string[] = [];
  const left = new Map<string, number>();
  for (const t of a) left.set(t.key, (left.get(t.key) ?? 0) + 1);
  for (const t of b) { const n = left.get(t.key) ?? 0; if (n > 0) left.set(t.key, n - 1); else onlySource.push(t.shown); }
  return { same, onlyClaim, onlySource, question };
}

const five = (w: string[]): string => `"${w.slice(0, 5).join(' ')}${w.length > 5 ? ' ...' : ''}"`;
/** The reason a person can use when the figures are in the source sentence but the wording is not the same. */
export function wordingReason(r: WordingResult, hasFigures: boolean): string {
  const lead = hasFigures ? 'The numbers are in this source sentence, but the wording differs.' : 'The source sentence is close, but the wording differs.';
  if (r.question) return `${lead} The source sentence is a question. Compare the two.`;
  const parts = [r.onlyClaim.length ? `Only here: ${five(r.onlyClaim)}.` : '', r.onlySource.length ? `Only in the source: ${five(r.onlySource)}.` : '', !r.onlyClaim.length && !r.onlySource.length ? 'The words are the same, but they come in a different order, or a capital letter, a sign or a figure such as 5m can be read two ways.' : ''].filter(Boolean);
  return `${lead} ${parts.join(' ')} Compare the two.`;
}
