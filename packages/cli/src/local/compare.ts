// The strict local comparison of one sentence with the pages it links. FOUND IN SOURCE is given only when it is clearly right,
// that is when the wording is the same as one source sentence (see same-wording.ts):
// one single source sentence holds every number and date of the sentence, each with the same value, kind, unit or currency and
// qualifier, each standing next to the same words, in the same order, and the key words agree. Anything the tool cannot settle
// safely is CHECK BY HAND. It does not judge meaning and does not read grammar.
import { dateInText, parseDateClaim } from '../../../engine/src/lib/quality/dates';
import { extractFacts, type Extracted, type Fact } from './numbers.js';
import { contentWords, directions, names } from './words.js';
import { sameWording, wordingReason } from './same-wording.js';

export type Outcome = 'found' | 'not_in_source' | 'check_by_hand';

export interface Comparison {
  outcome: Outcome;
  reasons: string[];
  /** The one source sentence the comparison used, shortened, or undefined when nothing shares a word. */
  closest?: string;
  source: string;
}

const NEGATION = /\b(?:not|never|no|none|nobody|nothing|neither|nor|cannot|without)\b|n[’']t\b/gi;
const MIN_WORDS = 3;
const FOUND_SHARE = 0.6;
const PART_SHARE = 0.35;

const negations = (s: string): string[] => (s.toLowerCase().match(NEGATION) ?? []).map((n) => n.replace('’', "'"));
const fmt = (x: number): string => String(Number(x.toPrecision(12)));

/** Shortens a sentence to about `max` characters around the first place any of the given words appears. */
export function shorten(text: string, words: string[], max = 170): string {
  const t = text.replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const lower = t.toLowerCase();
  let at = -1;
  for (const w of words) {
    const i = lower.indexOf(w.toLowerCase().slice(0, 5));
    if (i >= 0) { at = i; break; } // the first word in the list that appears: numbers come first
  }
  const start = Math.max(0, Math.min(at < 0 ? 0 : at - 40, t.length - max));
  return `${start > 0 ? '...' : ''}${t.slice(start, start + max).trim()}${start + max < t.length ? '...' : ''}`;
}

/** Do the two facts say the same thing (value, kind, unit or currency, period, qualifier)? Dates are looked up in the source date. */
function sameFact(c: Fact, s: Fact): boolean {
  if (c.kind === 'date' || s.kind === 'date') {
    if (c.kind !== s.kind) return false;
    const parts = parseDateClaim(c.text);
    return parts ? dateInText(parts, s.text) : c.key === s.key;
  }
  return c.key === s.key;
}

/** Is the claim's fact tied to the same words as the source's? With several numbers, both the word before and the word after must agree. */
const TIME_KINDS = new Set(['quarter', 'half', 'fy', 'decade', 'month', 'date', 'ord']);
function bound(c: Fact, s: Fact, multi: boolean): boolean {
  if (TIME_KINDS.has(c.kind)) return true; // a quarter, decade or date stands for itself; the order of the numbers ties it
  if (multi) return c.before === s.before && (c.after === s.after || c.after === null || s.after === null);
  if (c.after !== null && c.after === s.after) return true;
  return c.before !== null && c.before === s.before;
}

// A sentence ends at . ! ? before a capital letter, a digit or a quote, except after a title or an abbreviation.
const ABBREV_SPLIT = /(?<=[.!?])(?<!\b(?:Dr|Mr|Mrs|Ms|Prof|St|No|approx|vs|e\.g|i\.e|U\.S|U\.K|Inc|Ltd|Co|Corp|Jr|Sr|[A-Z])\.)\s+(?=[A-Z0-9"\u201C(])/;

interface Eval { outcome: Outcome; reasons: string[]; share: number; id: number }

export class SourceIndex {
  readonly sents: string[] = [];
  private readonly post = new Map<string, number[]>();
  private readonly ext: Extracted[] = [];
  private readonly values = new Set<string>();
  private readonly cut = new Set<number>();
  private readonly keys = new Set<string>();
  private readonly byValue = new Map<string, number[]>();

  constructor(readonly url: string, text: string) {
    // A note marker stuck to the end of a sentence, such as "8,844 m.(41) On 8 December", is not part of the sentence.
    // Only directly after . ! ? or a closing quote and before a space or the end: "Article 5(2)" and "737(800)" stay whole.
    const plain = text.replace(/(?<=[.!?"\u201D\u2019])(?:\((?:note\s+)?\d{1,3}\))+(?=\s|$)/gu, '');
    for (const block of plain.split(/\n+/)) {
      for (const part of block.split(ABBREV_SPLIT)) {
        for (let i = 0; i < part.length; i += 700) {
          let piece = part.slice(i, i + 700);
          if (i + 700 < part.length) { const sp = piece.lastIndexOf(' '); if (sp > 300) piece = piece.slice(0, sp); }
          if (piece.trim().length < 3 || this.sents.length >= 400000) continue;
          const id = this.sents.length;
          if (part.length > 700) this.cut.add(id); // a sentence cut in pieces is never FOUND
          this.sents.push(piece.trim());
          for (const w of contentWords(piece)) {
            const list = this.post.get(w);
            if (list) list.push(id); else this.post.set(w, [id]);
          }
          const e = extractFacts(piece.trim());
          this.ext.push(e);
          for (const f of e.facts) {
            this.keys.add(f.key);
            for (const v of f.vals) {
              const k = fmt(v);
              this.values.add(k);
              const l = this.byValue.get(k);
              if (l) { if (l.length < 200) l.push(id); } else this.byValue.set(k, [id]);
            }
          }
        }
      }
    }
  }

  /** Is this claim fact anywhere on the page, in any sentence (by value, or by date)? */
  private onPage(c: Fact): boolean {
    if (c.kind === 'date') { const p = parseDateClaim(c.text); return p ? this.sents.some((s) => dateInText(p, s)) : this.keys.has(c.key); }
    if (this.keys.has(c.key)) return true;
    return c.vals.length > 0 && c.vals.every((v) => this.values.has(fmt(v)));
  }

  private evaluate(claim: string, cx: Extracted, want: string[], id: number, anchorText: string): Eval {
    const text = this.sents[id] as string;
    const sx = this.ext[id] as Extracted;
    const not: string[] = [];
    const hand: string[] = [];
    const multi = cx.facts.length >= 2 || sx.facts.length >= 2;
    let last = -1;
    const taken = new Set<number>();
    for (const c of cx.facts) {
      const same = sx.facts.map((f, i) => [f, i] as const).filter(([f]) => sameFact(c, f));
      const tied = same.filter(([f]) => bound(c, f, multi));
      if (tied.length === 1) {
        const at = (tied[0] as readonly [Fact, number])[1];
        if (taken.has(at)) hand.push(`The number ${c.text} and another number of the sentence match the same place in the source.`);
        else if (at < last) hand.push(`The numbers are in a different order in the source sentence (${c.text}).`);
        taken.add(at); last = Math.max(last, at);
      } else if (tied.length > 1) hand.push(`The number ${c.text} could match more than one place in the source sentence.`);
      else if (same.length) hand.push(`The number ${c.text} is in the source sentence, but next to different words.`);
      else if (this.onPage(c)) hand.push(`The ${c.kind === 'date' ? 'date' : 'number'} ${c.text} is on the page, but not in the same sentence with the same unit and words.`);
      else if (c.soft) hand.push(`The number ${c.text} is not on the page in that form.`);
      else not.push(c.kind === 'date' ? `The date ${c.text} does not appear in the linked source.` : `${c.text} does not appear in the linked source.`);
    }
    if (cx.facts.length) {
      for (const f of cx.flags) hand.push(`The sentence has a number that can be read two ways: ${f}.`);
      for (const f of sx.flags) hand.push(`The source sentence has a number that can be read two ways: ${f}.`);
      if (cx.periods !== sx.periods && cx.facts.some((f) => f.kind !== 'date')) hand.push(`The sentence says "${cx.periods || 'no period'}" and the source sentence says "${sx.periods || 'no period'}" (per month is not per year).`);
    }
    // The words between the facts: the same key words in the same single source sentence.
    const wantRest = contentWords(cx.rest);
    const haveRest = new Set(contentWords(sx.rest));
    const share = wantRest.length ? wantRest.filter((w) => haveRest.has(w)).length / wantRest.length : 1;
    const minWords = cx.facts.some((f) => !TIME_KINDS.has(f.kind)) ? MIN_WORDS - 1 : MIN_WORDS;
    if (want.length < minWords) hand.push(`Too few meaningful words to compare (${want.length}), so the words were not compared.`);
    else if (share < PART_SHARE) not.push(`The source sentence does not share the key words of this sentence (${Math.round(share * 100)} percent).`);
    else if (share < FOUND_SHARE) hand.push(`The source sentence shares only part of the wording (${Math.round(share * 100)} percent of the key words).`);
    // Negation, direction and names.
    const a = negations(claim).sort().join(',');
    const b = negations(text).sort().join(',');
    if ((a === '') !== (b === '')) hand.push(a ? `The sentence says "${negations(claim)[0]}" and the source sentence has no negation.` : `The source sentence says "${negations(text)[0]}" and the sentence has no negation.`);
    const dc = directions(cx.rest);
    const ds = directions(sx.rest);
    if (dc.up.length && !dc.down.length && ds.down.length && !ds.up.length) hand.push(`The sentence says "${dc.up[0]}" and the source sentence says "${ds.down[0]}".`);
    else if (dc.down.length && !dc.up.length && ds.up.length && !ds.down.length) hand.push(`The sentence says "${dc.down[0]}" and the source sentence says "${ds.up[0]}".`);
    const fromLink = new Set(names(anchorText));
    const nc = names(cx.rest).filter((n) => !fromLink.has(n));
    const ns = names(sx.rest);
    // A name of the sentence that the source sentence does not have at all (Texas against Ohio) is CHECK BY HAND.
    const lowerText = text.toLowerCase();
    for (const n of new Set(nc)) if (!lowerText.includes(n)) { hand.push(`The name ${n} is not in the source sentence.`); break; }
    // The names of the sentence, in order, must be found in the source sentence in that order (names only in one of them are ignored).
    const common = [...new Set(nc)].filter((n) => ns.includes(n));
    let at = 0;
    for (const n of common) { const i = ns.indexOf(n, at); if (i < 0) { hand.push(`The names ${common.join(' and ')} come in a different order in the source sentence.`); break; } at = i + 1; }
    if (this.cut.has(id)) hand.push('The source sentence is very long and was read in pieces, so it was not compared as a whole.');
    // FOUND only when the wording is the same as well: the two token lists must be equal.
    if (!not.length && !hand.length) {
      const w = sameWording(claim, anchorText, text);
      if (!w.same) hand.push(wordingReason(w, cx.facts.length > 0));
    }
    return { outcome: not.length ? 'not_in_source' : hand.length ? 'check_by_hand' : 'found', reasons: [...new Set([...not, ...hand])], share, id };
  }

  /** `anchorText` is the text of the links in the sentence ("according to Wikipedia"): a name taken from it is not asked for in the source sentence. */
  compare(claim: string, anchorText = ''): Comparison {
    const want = contentWords(claim);
    const cx = extractFacts(claim);
    const counts = new Map<number, number>();
    for (const w of want) for (const id of this.post.get(w) ?? []) counts.set(id, (counts.get(id) ?? 0) + 1);
    const cand = new Set<number>([...counts.entries()].sort((x, y) => y[1] - x[1]).slice(0, 8).map((e) => e[0]));
    for (const f of cx.facts) for (const v of f.vals.slice(0, 1)) for (const id of (this.byValue.get(fmt(v)) ?? []).slice(0, 60)) if (counts.has(id)) cand.add(id);
    const rank: Record<Outcome, number> = { found: 0, check_by_hand: 1, not_in_source: 2 };
    let best: Eval | undefined;
    for (const id of cand) {
      if ((counts.get(id) ?? 0) === 0) continue;
      const e = this.evaluate(claim, cx, want, id, anchorText);
      if (!best || rank[e.outcome] < rank[best.outcome] || (rank[e.outcome] === rank[best.outcome] && (e.reasons.length < best.reasons.length || (e.reasons.length === best.reasons.length && e.share > best.share)))) best = e;
    }
    if (!best) {
      // No source sentence shares a word with this sentence.
      const not = cx.facts.filter((f) => !f.soft && !this.onPage(f)).map((f) => (f.kind === 'date' ? `The date ${f.text} does not appear in the linked source.` : `${f.text} does not appear in the linked source.`));
      return { outcome: 'not_in_source', reasons: [...not, 'The source does not share the key words of this sentence (0 percent).'], source: this.url };
    }
    const closestRaw = this.sents[best.id] as string;
    return {
      outcome: best.outcome,
      reasons: best.reasons,
      ...(best.share > 0 ? { closest: shorten(closestRaw, [...cx.facts.map((f) => f.text), ...want]) } : {}),
      source: this.url,
    };
  }
}
