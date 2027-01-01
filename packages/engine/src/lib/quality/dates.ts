// SPDX-License-Identifier: AGPL-3.0-only
// Calendar dates in article sentences. A date is ONE claim ("October 25, 2026"), not a bare number ("25") plus a year, and
// it is looked up in a source in any of its usual written forms. No dependencies, so the CLI can bundle it.
//
// Recognised: "October 25", "Oct. 25", "25 October", "the 25th of October", "October 25, 2026", "October 25th",
// ranges ("October 25-27", "25-27 October", "October 25 to November 2"), ISO "2026-10-25" and "10/25/2026".
// A month name followed by a number that is really a count ("In May 25 percent of users", "May 25 people") is NOT a date:
// the number stays a number claim and is checked. Only a month and day that read as a date on their own are taken.

const NAMES = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const ABBR: string[][] = [["jan"], ["feb"], ["mar"], ["apr"], ["may"], ["jun"], ["jul"], ["aug"], ["sept", "sep"], ["oct"], ["nov"], ["dec"]];
const MAX_DAY = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const MONTH = `(?:${NAMES.join("|")}|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)(?![a-z])\\.?`;
const SFX = "(?:st|nd|rd|th)";
const YEAR = "(?:19|20)\\d\\d";
const SEP = "(?:\\s*[-\\u2010-\\u2015]\\s*|\\s+(?:to|through|thru|until)\\s+)";

export type DateParts = {
  year?: number;
  /** Zero-based months and day numbers of the first day and, for a range, the last day. */
  m1: number;
  d1: number;
  m2?: number;
  d2?: number;
  /** The day and month numbers came from a numeric form typed by the author, e.g. "10/25/2026". */
  literal?: string;
};

type Found = { index: number; end: number; text: string; parts: DateParts; explicit: boolean };

const monthIndex = (w: string): number => NAMES.findIndex((n) => w.toLowerCase().replace(/\./g, "").slice(0, 3) === n.slice(0, 3));
const dayOk = (m: number, d: number) => m >= 0 && d >= 1 && d <= (MAX_DAY[m] ?? 0);
/** A month name has to be written as a name: "may 25" in lower case is a verb, not a date. */
const capitalised = (w: string) => w[0] === w[0]!.toUpperCase();

// Words that can follow a date with no year ("October 25 is the deadline"). Anything else after it ("May 25 people",
// "March 25 percent") reads as a count, so the number is checked as a number, not skipped as a date.
const CONNECTORS = new Set(("a an and are as at be been before but by can could did does for from had has have if in is it its may might must of on or " +
  "so than that the then through to until was we were when where which while will with would after during also only all our their his her your you they he she i " +
  "this these those not no just begins began begin starts started start ends ended end opens opened closes closed launches launched marks marked falls fell " +
  "runs ran arrives arrived comes came becomes became takes took").split(" "));

function trailOk(rest: string, explicit: boolean): boolean {
  if (explicit || rest === "") return true;
  if (/^\s/.test(rest)) {
    const w = /^\s+(\p{L}[\p{L}'\u2019]*)/u.exec(rest);
    if (w) return CONNECTORS.has(w[1]!.toLowerCase());
    return !/^\s+[\d$\u20ac\u00a3%]/.test(rest);
  }
  return !/^(?:[\p{L}\d%]|\.\d)/u.test(rest);
}

function build(): RegExp[] {
  const D = `(\\d{1,2})(${SFX})?(?!\\d)`;
  const Y = `(?:,?\\s+(${YEAR})(?!\\d))?`;
  const NOTLEAD = "(?<![\\d.$\\u20ac\\u00a3/-])";
  return [
    // October 25 / October 25th / October 25-27 / October 25 to November 2, with an optional year
    new RegExp(`(?<![\\p{L}\\d])(${MONTH})\\s+${D}(?:${SEP}(?:(${MONTH})\\s+)?${D})?${Y}`, "giu"),
    // 25 October / 25th of October / 25-27 October
    new RegExp(`${NOTLEAD}${D}(?:${SEP}${D})?\\s+(?:of\\s+)?(${MONTH})${Y}`, "giu"),
    // 25 October to 2 November
    new RegExp(`${NOTLEAD}${D}\\s+(?:of\\s+)?(${MONTH})${SEP}${D}\\s+(?:of\\s+)?(${MONTH})${Y}`, "giu"),
  ];
}
const FORMS = build();
const ISO = /(?<![\w./-])((?:19|20)\d\d)[-/](\d{1,2})[-/](\d{1,2})(?!\d)(?![/-]\d)/g;
const SLASH = /(?<![\w./-])(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})(?![\d/])/g;

const num = (s: string | undefined) => (s === undefined ? undefined : Number(s));

function candidates(s: string): Found[] {
  const out: Found[] = [];
  const add = (m: RegExpMatchArray, parts: DateParts, explicit: boolean) => {
    // No pattern ends in a space, so the match is the date as written.
    out.push({ index: m.index!, end: m.index! + m[0].length, text: m[0], parts, explicit });
  };

  // Month first: groups 1 month, 2 day, 3 suffix, 4 month2, 5 day2, 6 suffix2, 7 year
  for (const m of s.matchAll(FORMS[0]!)) {
    if (!capitalised(m[1]!)) continue;
    const m1 = monthIndex(m[1]!);
    const d1 = Number(m[2]);
    if (!dayOk(m1, d1)) continue;
    const parts: DateParts = { m1, d1 };
    if (m[5] !== undefined) {
      const m2 = m[4] !== undefined ? monthIndex(m[4]) : m1;
      const d2 = Number(m[5]);
      if (!dayOk(m2, d2) || m2 < m1 || (m2 === m1 && d2 <= d1)) continue;
      parts.m2 = m2;
      parts.d2 = d2;
    }
    if (m[7] !== undefined) parts.year = Number(m[7]);
    add(m, parts, m[7] !== undefined || (m[5] !== undefined ? m[6] !== undefined : m[3] !== undefined));
  }
  // Day first, one month: groups 1 day, 2 suffix, 3 day2, 4 suffix2, 5 month, 6 year
  for (const m of s.matchAll(FORMS[1]!)) {
    if (!capitalised(m[5]!)) continue;
    const m1 = monthIndex(m[5]!);
    const d1 = Number(m[1]);
    if (!dayOk(m1, d1)) continue;
    const parts: DateParts = { m1, d1 };
    if (m[3] !== undefined) {
      const d2 = Number(m[3]);
      if (!dayOk(m1, d2) || d2 <= d1) continue;
      parts.m2 = m1;
      parts.d2 = d2;
    }
    if (m[6] !== undefined) parts.year = Number(m[6]);
    add(m, parts, m[6] !== undefined || (m[3] !== undefined ? m[4] !== undefined : m[2] !== undefined));
  }
  // Day first, two months: groups 1 day, 2 suffix, 3 month, 4 day2, 5 suffix2, 6 month2, 7 year
  for (const m of s.matchAll(FORMS[2]!)) {
    if (!capitalised(m[3]!) || !capitalised(m[6]!)) continue;
    const m1 = monthIndex(m[3]!);
    const m2 = monthIndex(m[6]!);
    const d1 = Number(m[1]);
    const d2 = Number(m[4]);
    if (!dayOk(m1, d1) || !dayOk(m2, d2) || m2 < m1 || (m2 === m1 && d2 <= d1)) continue;
    const parts: DateParts = { m1, d1, m2, d2 };
    if (m[7] !== undefined) parts.year = Number(m[7]);
    add(m, parts, m[7] !== undefined || m[5] !== undefined);
  }
  for (const m of s.matchAll(ISO)) {
    const m1 = Number(m[2]) - 1;
    const d1 = Number(m[3]);
    if (dayOk(m1, d1)) add(m, { year: Number(m[1]), m1, d1 }, true);
  }
  for (const m of s.matchAll(SLASH)) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    // 10/25/2026 is month first. Only when the first number cannot be a month (25/10/2026) is it read day first.
    const [mo, d] = a > 12 ? [b - 1, a] : [a - 1, b];
    if (!dayOk(mo, d)) continue;
    const y = m[3]!.length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    add(m, { year: y, m1: mo, d1: d, literal: m[0] }, true);
  }
  return out;
}

/** The calendar dates in a sentence, left to right and not overlapping, and the sentence with each date blanked out. */
export function extractDates(s: string): { dates: { index: number; text: string }[]; rest: string } {
  const all = candidates(s)
    .filter((c) => trailOk(s.slice(c.end), c.explicit))
    .sort((a, b) => a.index - b.index || b.end - a.end);
  const dates: { index: number; text: string }[] = [];
  // Built from pieces, one pass: a page with thousands of dates must not copy the whole text for each one.
  const pieces: string[] = [];
  let at = 0;
  for (const c of all) {
    if (c.index < at) continue;
    dates.push({ index: c.index, text: c.text.replace(/\.$/, "") });
    pieces.push(s.slice(at, c.index), " ".repeat(c.end - c.index));
    at = c.end;
  }
  pieces.push(s.slice(at));
  return { dates, rest: pieces.join("") };
}

/** If the whole string is one calendar date ("Oct. 25", "2026-10-25"), its parts. Otherwise null. */
export function parseDateClaim(claim: string): DateParts | null {
  const t = claim.trim().replace(/\.$/, "");
  if (!t || !/\d/.test(t)) return null;
  const all = candidates(t);
  const whole = all.filter((c) => c.index === 0 && c.text.replace(/\.$/, "") === t).sort((a, b) => b.end - a.end)[0];
  return whole ? whole.parts : null;
}

// ---------- looking a date up in source text ----------

const monSrc = (m: number) => `(?<![a-z])(?:${NAMES[m]}|${ABBR[m]!.join("|")})(?![a-z])\\.?`;
const daySrc = (d: number) => `0?${d}${SFX}?(?!\\d)`;
const SRC_SEP = "(?:\\s*[-\\u2010-\\u2015]\\s*|\\s+(?:to|through|thru|until)\\s+)";

function endpointForms(m: number, d: number, tail: string): string[] {
  return [`${monSrc(m)}\\s+(?:the\\s+)?(?<!\\d)${daySrc(d)}${tail}`, `(?<!\\d)${daySrc(d)}\\s+(?:of\\s+)?${monSrc(m)}${tail}`];
}

/** Is this date in the text, written in any usual form (October 25, Oct. 25, 25 October, 25th of October, 2026-10-25, 10/25/2026)? */
export function dateInText(p: DateParts, text: string): boolean {
  const t = text.toLowerCase().replace(/\u00a0/g, " ").replace(/\s+/g, " ");
  const tail = p.year === undefined ? "" : `,?\\s+${p.year}(?!\\d)`;
  const forms: string[] = [];
  if (p.m2 === undefined || p.d2 === undefined) {
    forms.push(...endpointForms(p.m1, p.d1, tail));
    const mm = `0?${p.m1 + 1}`;
    const yr = p.year === undefined ? "\\d{2,4}" : `(?:${p.year}|${String(p.year).slice(2)})`;
    forms.push(`(?<![\\d./-])${p.year ?? "\\d{4}"}[-/.]${mm}[-/.]${daySrc(p.d1)}(?![/-]\\d)`);
    forms.push(`(?<![\\d./-])${mm}/${daySrc(p.d1)}/${yr}(?![\\d/])`);
    if (p.d1 > 12) forms.push(`(?<![\\d./-])${daySrc(p.d1)}[/.]${mm}[/.]${yr}(?![\\d/])`);
  } else {
    const { m1, d1, m2, d2 } = p;
    const yr = tail;
    // October 25-27, October 25 to November 2
    forms.push(`${monSrc(m1)}\\s+(?:the\\s+)?(?<!\\d)${daySrc(d1)}${SRC_SEP}(?:${monSrc(m2)}\\s+(?:the\\s+)?)?(?<!\\d)${daySrc(d2)}${yr}`);
    // 25-27 October, 25 October to 2 November
    if (m1 === m2) forms.push(`(?<!\\d)${daySrc(d1)}${SRC_SEP}${daySrc(d2)}\\s+(?:of\\s+)?${monSrc(m1)}${yr}`);
    forms.push(`(?<!\\d)${daySrc(d1)}\\s+(?:of\\s+)?${monSrc(m1)}${SRC_SEP}${daySrc(d2)}\\s+(?:of\\s+)?${monSrc(m2)}${yr}`);
  }
  if (p.literal) forms.push(`(?<![\\d/])${p.literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\d/])`);
  return forms.some((f) => new RegExp(f, "u").test(t));
}

/** One calendar date or date range, as a claim string from findNumbers. */
export const isDateClaim = (claim: string): boolean => parseDateClaim(claim) !== null;
