// The strict local comparison of one sentence with the pages it links. It looks for the sentence's words and every one of
// its numbers in the page, and keeps the closest source sentence so a person can compare the two. It does not judge meaning.
// Anything it cannot settle is CHECK BY HAND, never a pass.
import { dateInText, parseDateClaim } from '../../../engine/src/lib/quality/dates';
import { extractNumbers, numberIn, type Num } from './numbers.js';

export type Outcome = 'found' | 'not_in_source' | 'check_by_hand';

export interface Comparison {
  outcome: Outcome;
  reasons: string[];
  /** The closest sentence of the source, shortened, or undefined when nothing shares a word. */
  closest?: string;
  source: string;
}

const STOP = new Set(
  ('the and for are but you your with that this from have has had was were will can may its their they them our out all any one two more most than then also into over about when what where while which who how why per each other such only just been being does did doing very ' +
    'there these those would could should some many much after before during between said says according report reports link also however because since like make made makes use used uses').split(' '),
);
const NEGATION = /\b(?:not|never|no|none|nobody|nothing|neither|nor|cannot|without)\b|n[’']t\b/gi;
const MIN_WORDS = 3;
const FOUND_SHARE = 0.6;
const PART_SHARE = 0.35;

const stem = (w: string): string => {
  const x = w.replace(/^'+|'+$/g, '').replace(/ies$/, 'y').replace(/(?<=[^s])s$/, '');
  return x.length > 5 ? x.slice(0, 5) : x;
};
const NEG_WORD = /^(?:not|never|none|nobody|nothing|neither|nor|cannot|without)$|n['’]t$/;
export function contentWords(s: string): string[] {
  return [...new Set((s.toLowerCase().match(/[a-z][a-z'’-]*/g) ?? []).filter((w) => w.length > 3 && !STOP.has(w) && !NEG_WORD.test(w)).map(stem))];
}
const negations = (s: string): string[] => (s.toLowerCase().match(NEGATION) ?? []).map((n) => n.replace('’', "'"));

/** Shortens a sentence to about `max` characters around the first place any of the given words appears. */
export function shorten(text: string, words: string[], max = 170): string {
  const t = text.replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const lower = t.toLowerCase();
  let at = -1;
  for (const w of words) {
    const i = lower.indexOf(w.slice(0, 5));
    if (i >= 0 && (at < 0 || i < at)) at = i;
  }
  const start = Math.max(0, Math.min(at < 0 ? 0 : at - 40, t.length - max));
  return `${start > 0 ? '...' : ''}${t.slice(start, start + max).trim()}${start + max < t.length ? '...' : ''}`;
}

export class SourceIndex {
  readonly sents: string[] = [];
  private readonly post = new Map<string, number[]>();
  private readonly nums: Num[][] = [];
  private readonly pool: Num[] = [];

  constructor(readonly url: string, text: string) {
    for (const block of text.split(/\n+/)) {
      for (const part of block.split(/(?<=[.!?])\s+(?=[A-Z0-9"“(])/)) {
        for (let i = 0; i < part.length; i += 700) {
          let piece = part.slice(i, i + 700);
          if (i + 700 < part.length) { const sp = piece.lastIndexOf(' '); if (sp > 300) piece = piece.slice(0, sp); }
          if (piece.trim().length < 3 || this.sents.length >= 400000) continue;
          const id = this.sents.length;
          this.sents.push(piece.trim());
          for (const w of contentWords(piece)) {
            const list = this.post.get(w);
            if (list) list.push(id); else this.post.set(w, [id]);
          }
          const { numbers } = extractNumbers(piece);
          this.nums.push(numbers);
          this.pool.push(...numbers);
        }
      }
    }
  }

  compare(claim: string): Comparison {
    const want = contentWords(claim);
    const { numbers, dates } = extractNumbers(claim);
    const counts = new Map<number, number>();
    for (const w of want) for (const id of this.post.get(w) ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
    // The closest sentence: most shared words, then the one that also carries the claim's numbers.
    const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
    let best = -1;
    let bestScore = -1;
    for (const [id, c] of top) {
      const pool = this.nums[id] as Num[];
      const score = c + numbers.filter((n) => numberIn(n, pool)).length * 0.5;
      if (score > bestScore) { bestScore = score; best = id; }
    }
    const lo = Math.max(0, best - 1);
    const hi = Math.min(this.sents.length - 1, best + 1);
    const windowIds = best < 0 ? [] : Array.from({ length: hi - lo + 1 }, (_, k) => lo + k);
    const windowText = windowIds.map((i) => this.sents[i]).join(' ');
    const windowPool = windowIds.flatMap((i) => this.nums[i] as Num[]);
    const closestRaw = best >= 0 ? (this.sents[best] as string) : undefined;

    const not: string[] = [];
    const hand: string[] = [];
    for (const n of numbers) {
      if (numberIn(n, windowPool)) continue;
      if (numberIn(n, this.pool)) hand.push(`The number ${n.text} is on the page, but not next to matching words.`);
      else not.push(`${n.text} does not appear in the linked source.`);
    }
    for (const d of dates) {
      const parts = parseDateClaim(d);
      if (parts && dateInText(parts, windowText)) continue;
      if (parts && this.sents.some((s) => dateInText(parts, s))) hand.push(`The date ${d} is on the page, but not next to matching words.`);
      else not.push(`The date ${d} does not appear in the linked source.`);
    }

    let share = 0;
    if (want.length) {
      const have = new Set(contentWords(windowText));
      share = want.filter((w) => have.has(w)).length / want.length;
    }
    if (want.length < MIN_WORDS) hand.push(`Too few meaningful words to compare (${want.length}), so the words were not compared.`);
    else if (share < PART_SHARE) not.push(`The source does not share the key words of this sentence (${Math.round(share * 100)} percent).`);
    else if (share < FOUND_SHARE) hand.push(`The source shares only part of the wording (${Math.round(share * 100)} percent of the key words).`);

    if (closestRaw !== undefined) {
      const a = negations(claim).sort().join(',');
      const b = negations(closestRaw).sort().join(',');
      if ((a === '') !== (b === '')) {
        hand.push(a ? `The sentence says "${negations(claim)[0]}" and the closest source sentence has no negation.` : `The closest source sentence says "${negations(closestRaw)[0]}" and the sentence has no negation.`);
      }
    } else if (negations(claim).length) {
      hand.push('The sentence has a negation and no source sentence was close enough to compare.');
    }

    const outcome: Outcome = not.length ? 'not_in_source' : hand.length ? 'check_by_hand' : 'found';
    return {
      outcome,
      reasons: [...not, ...hand],
      ...(closestRaw !== undefined && share > 0 ? { closest: shorten(closestRaw, want) } : {}),
      source: this.url,
    };
  }
}

const RANK: Record<Outcome, number> = { found: 0, check_by_hand: 1, not_in_source: 2 };

/** The best comparison over several sources: the one that found the sentence, else the closest. */
export function bestOf(list: Comparison[]): Comparison {
  return list.reduce((a, b) => (RANK[b.outcome] < RANK[a.outcome] || (RANK[b.outcome] === RANK[a.outcome] && b.reasons.length < a.reasons.length) ? b : a));
}
