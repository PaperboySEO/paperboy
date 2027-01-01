// Every number in a sentence, as a value with a kind (plain, percent, money), so two spellings of one figure compare equal
// ("1,500", "1.5K", "1.5 thousand", "fifteen hundred") and two different things never do ("12%" against "12 customers",
// "$50" against "50 cents"). Used only by the local check. Dates are read by the engine and kept whole.
import { contentWords } from './words.js';
import { dateInText, extractDates, parseDateClaim } from '../../../engine/src/lib/quality/dates';

export type NumKind = 'plain' | 'percent' | 'money';
export interface Num {
  /** The number as written in the sentence. */
  text: string;
  value: number;
  kind: NumKind;
  /** Content words within four words either side, so a number can be tied to the words it stands next to. */
  ctx: string[];
}
export interface Extracted {
  numbers: Num[];
  /** Calendar dates as written, checked as dates. */
  dates: string[];
}

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const MULT: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12 };
const WORD_NUM = new RegExp(`\\b(?:${[...Object.keys(SMALL), 'hundred', ...Object.keys(MULT)].join('|')})\\b`, 'gi');
const SUFFIX: Record<string, number> = { k: 1e3, m: 1e6, b: 1e9, t: 1e12 };

/** Labels that number a list or a step, not a quantity: "Step 3", "Figure 2", "Q3", "version 2". */
const LABEL_BEFORE = /\b(?:steps?|phases?|parts?|chapters?|sections?|figures?|fig|tables?|items?|questions?|rule|rules|tip|tips|no|nos|number|version|ver|v|page|pages|p|pp|slide|appendix|lesson|day|week|level|stage|round|issue|vol|volume|q)\.?\s*#?$/i;

const DIGIT_RE = /(?<![\w.,])([$€£]\s?)?(\d{1,3}(?:,\d{3})+|\d+)(\.\d+)?(?:\s?(%|percent\b|per cent\b|percentage points?\b|¢|cents?\b|dollars?\b|euros?\b|pounds?\b|usd\b|eur\b|gbp\b|(?:[kKmMbBtT](?![A-Za-z]))|thousand\b|million\b|billion\b|trillion\b))?/gi;

function kindOf(symbol: string | undefined, unit: string): NumKind {
  const u = unit.toLowerCase();
  if (u === '%' || u.startsWith('percent') || u === 'per cent') return 'percent';
  if (symbol || u === '¢' || u.startsWith('cent') || /^(dollar|euro|pound|usd|eur|gbp)/.test(u)) return 'money';
  return 'plain';
}

/** "one" is a count only when a noun follows ("one office"), never in "one of the", "no one", "the one", "one another". */
function oneIsCount(before: string, after: string): boolean {
  if (/\b(?:no|any|every|each|the|which|this|that|which|whose|at|some|some\s*one|any\s*one|every\s*one|no\s*one)\s*$/i.test(before)) return false;
  const next = /^\s+([a-z']+)/i.exec(after)?.[1]?.toLowerCase();
  if (!next) return false;
  return !/^(of|another|or|and|can|could|should|must|may|might|will|would|who|that|which|is|was|has|had|thing|way|day|time|more|less|to|in|on|at|for|by|with|else|such|else|only|big|good|great|main|key)$/.test(next) && /^(?!.*'s$)[a-z]+$/.test(next);
}

function wordsValue(run: string[]): number | undefined {
  let total = 0;
  let current = 0;
  let any = false;
  for (const w of run) {
    const word = w.toLowerCase();
    if (word in SMALL) { current += SMALL[word] as number; any = true; }
    else if (word === 'hundred') { current = (current || 1) * 100; any = true; }
    else if (word in MULT) { total += (current || 1) * (MULT[word] as number); current = 0; any = true; }
  }
  return any ? total + current : undefined;
}

/** All numbers of a sentence: digits (1 and up, years included), spelled-out numbers, percents, money, K/M/B suffixes. */
export function extractNumbers(sentence: string): Extracted {
  const { dates, rest } = extractDates(sentence);
  const numbers: Num[] = [];
  const masked = rest.replace(/\u00a0/g, ' ');

  for (const m of masked.matchAll(DIGIT_RE)) {
    const idx = m.index ?? 0;
    const end = idx + m[0].length;
    const next = masked[end] ?? '';
    if (/[A-Za-z]/.test(next) && !m[4]) continue; // "3D", "B2B", "5G", "2x": part of a word
    if (/^\d+(?:st|nd|rd|th)$/i.test(masked.slice(idx, end + 2).trim())) { /* ordinal written with digits: still a number */ }
    const before = masked.slice(Math.max(0, idx - 24), idx);
    if (!m[4] && !m[1] && LABEL_BEFORE.test(before)) continue; // "Step 3", "Figure 2"
    if (/^\s*$/.test(before) && /^\s*[.)]\s/.test(masked.slice(end))) continue; // "3. " list marker
    let value = Number((m[2] as string).replace(/,/g, '') + (m[3] ?? ''));
    if (!Number.isFinite(value)) continue;
    const unit = m[4] ?? '';
    const u = unit.toLowerCase();
    if (u.length === 1 && u in SUFFIX) value *= SUFFIX[u] as number;
    else if (u in MULT) value *= MULT[u] as number;
    const isSuffix = /^[kmbt]$/.test(u) || u in MULT;
    const kind = kindOf(m[1]?.trim(), isSuffix ? '' : unit);
    const v = u === '¢' || u.startsWith('cent') ? value / 100 : value;
    numbers.push({ text: m[0].trim(), value: v, kind, ctx: around(masked, idx, end) });
  }

  // Spelled-out numbers: runs of number words joined by spaces, hyphens or "and".
  const wordRe = new RegExp(WORD_NUM.source, 'gi');
  const hits = [...masked.matchAll(wordRe)].map((m) => ({ w: m[0], start: m.index ?? 0, end: (m.index ?? 0) + m[0].length }));
  let i = 0;
  while (i < hits.length) {
    let j = i;
    while (j + 1 < hits.length && /^(?:[\s-]+|\s+and\s+)$/i.test(masked.slice((hits[j] as { end: number }).end, (hits[j + 1] as { start: number }).start))) j++;
    const run = hits.slice(i, j + 1);
    const first = run[0] as { w: string; start: number };
    const last = run[run.length - 1] as { end: number };
    const text = masked.slice(first.start, last.end);
    const single = run.length === 1 && first.w.toLowerCase() === 'one';
    const before = masked.slice(Math.max(0, first.start - 24), first.start);
    const skip = (single && !oneIsCount(before, masked.slice(last.end))) || LABEL_BEFORE.test(before);
    const value = skip ? undefined : wordsValue(run.map((r) => r.w));
    if (value !== undefined) {
      const after = masked.slice(last.end, last.end + 16);
      const pct = /^\s?(?:%|percent\b|per cent\b)/i.test(after);
      numbers.push({ text, value, kind: pct ? 'percent' : 'plain', ctx: around(masked, first.start, last.end) });
    }
    i = j + 1;
  }
  return { numbers, dates: dates.map((d) => d.text) };
}

function around(s: string, start: number, end: number): string[] {
  const before = s.slice(Math.max(0, start - 70), start).split(/\s+/).filter(Boolean).slice(-4).join(' ');
  const after = s.slice(end, end + 70).split(/\s+/).filter(Boolean).slice(0, 4).join(' ');
  return contentWords(`${before} ${after}`);
}

const close = (a: number, b: number): boolean => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));

/** Does the claim's number stand among the numbers of a passage? Percent must be percent, plain must be plain; money may be plain. */
export function numberIn(n: Num, pool: Num[]): boolean {
  return pool.some((p) => close(p.value, n.value) && (n.kind === p.kind || (n.kind === 'money' && p.kind === 'plain')));
}

export function dateIn(date: string, text: string): boolean {
  const parts = parseDateClaim(date);
  return parts ? dateInText(parts, text) : false;
}

/** The number stands in the passage next to words of the claim, not just somewhere in it. */
export function numberNear(n: Num, pool: Num[], want: Set<string>): boolean {
  return pool.some((p) => close(p.value, n.value) && (n.kind === p.kind || (n.kind === 'money' && p.kind === 'plain')) && p.ctx.some((w) => want.has(w)));
}
