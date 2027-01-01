// Every number, date and number-like thing of a sentence, as a "fact" that says exactly what it is: the value, its kind
// (plain, percent, money, range, decade, quarter...), its unit or currency, its qualifier (about, more than, up to...), and the
// words it stands next to. Two spellings of one figure give one key ("1,500", "1.5K", "1.5 million", "fifteen hundred"), and
// two different things never do ("12%" and "12 customers", "$50" and "50 euros", "5 km" and "5 miles", "Q3" and "Q4").
// Used only by the local check. What the tool cannot read safely is flagged, and the comparison then says CHECK BY HAND.
import { extractDates } from '../../../engine/src/lib/quality/dates';
import { isAnchor, stem } from './words.js';

export interface Fact {
  /** As written (with its qualifier and unit). */
  text: string;
  kind: string;
  /** Same key means the same claim: kind, unit, period, qualifier and value. */
  key: string;
  /** The absolute numbers inside it, so "is this number anywhere on the page" can be asked. */
  vals: number[];
  /** A word-like or name-like fact: if the page does not have it, that is CHECK BY HAND, not NOT IN SOURCE. */
  soft: boolean;
  start: number;
  end: number;
  /** The nearest content word before and after the fact (stemmed), or null. */
  before: string | null;
  after: string | null;
}
export interface Extracted {
  facts: Fact[];
  /** Reasons this sentence's numbers cannot be read safely. Any of them makes the comparison CHECK BY HAND. */
  flags: string[];
  /** The periods the sentence names ("per month", "yearly"), sorted, so "per month" is never "per year". */
  periods: string;
  /** The sentence with every fact blanked, for reading the words between them. */
  rest: string;
  /** Legacy view: the numbers, and the calendar dates as written. */
  numbers: Fact[];
  dates: string[];
}

const SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const MULT: Record<string, number> = { thousand: 1e3, million: 1e6, billion: 1e9, trillion: 1e12, dozen: 12 };
const WORD_NUM = new RegExp(`\\b(?:${[...Object.keys(SMALL), 'hundred', ...Object.keys(MULT)].join('|')})\\b`, 'gi');

const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const ORD_WORDS: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10 };
const FRACTION_DEN: Record<string, number> = { half: 2, halves: 2, third: 3, thirds: 3, quarter: 4, quarters: 4, fourth: 4, fourths: 4, fifth: 5, fifths: 5, sixth: 6, sixths: 6, seventh: 7, sevenths: 7, eighth: 8, eighths: 8, ninth: 9, ninths: 9, tenth: 10, tenths: 10 };
const MULT_WORDS: Record<string, number> = { double: 2, doubled: 2, doubles: 2, doubling: 2, twice: 2, triple: 3, tripled: 3, triples: 3, tripling: 3, treble: 3, trebled: 3, quadruple: 4, quadrupled: 4, halved: 0.5 };

const LABEL_WORDS = 'steps?|phases?|parts?|chapters?|sections?|figures?|fig|tables?|items?|questions?|rules?|tips?|version|ver|pages?|pp?|slides?|appendix|lessons?|day|week|level|stage|round|issue|vol|volume|model|series|grade|class|floor|room|unit|channel|route|highway|gate|terminal|season|episode|game|book|track|article|clause|rank|seed|tier|generation|gen|edition|release|update|patch|build|number|no|nos';
const LABEL_BEFORE = new RegExp(`\\b(${LABEL_WORDS})\\.?\\s*#?\\s*$`, 'i');
const NOT_NAME = new Set(('in on at by of to as if it is so we he she they you the and for but from with into over under since during until after before between through early late mid nearly almost roughly around approximately exactly about another overall total currently today yesterday tomorrow last next first second third many several just still already now later soon recently globally annually only some more most less fewer each every all both these those this that there here also then when where while about above below up down than ' + MONTHS.join(' ')).split(' '));

// ---- qualifiers ----
const QUAL_BEFORE: [RegExp, string][] = [
  [/(?:^|[\s(])(?:at\s+least|a\s+minimum\s+of|minimum\s+of|min\.?|no\s+less\s+than|no\s+fewer\s+than|not\s+less\s+than|not\s+fewer\s+than)\s*$/i, 'atleast'],
  [/(?:^|[\s(])(?:>=|\u2265)\s*$/, 'atleast'],
  [/(?:^|[\s(])(?:up\s+to|at\s+most|a\s+maximum\s+of|maximum\s+of|max\.?|no\s+more\s+than|not\s+more\s+than|as\s+many\s+as|as\s+much\s+as)\s*$/i, 'atmost'],
  [/(?:^|[\s(])(?:<=|\u2264)\s*$/, 'atmost'],
  [/(?:^|[\s(])(?:just\s+|well\s+)?(?:over|above|more\s+than|greater\s+than|exceeding|in\s+excess\s+of|upwards?\s+of|north\s+of)\s*$/i, 'over'],
  [/(?:^|[\s(])>\s*$/, 'over'],
  [/(?:^|[\s(])(?:just\s+|well\s+)?(?:under|below|less\s+than|fewer\s+than|lower\s+than)\s*$/i, 'under'],
  [/(?:^|[\s(])<\s*$/, 'under'],
  [/(?:^|[\s(])(?:about|around|approximately|approx\.?|roughly|circa|c\.|some|~|\u2248)\s*$/i, 'approx'],
  [/(?:^|[\s(])(?:nearly|almost)\s*$/i, 'nearly'],
  [/(?:^|[\s(])(?:exactly|precisely)\s*$/i, 'exact'],
];
const QUAL_AFTER = /^(?:\s*or\s+(more|over|higher|greater|fewer|less|lower|so)\b|\s+and\s+(up|over|above|under|below)\b|\s*plus\b|\s?\+(?![\d\w]))/i;
const qualAfterClass = (w: string): string => (/more|over|higher|greater|up|above|plus|\+/.test(w) ? 'atleast' : w === 'so' ? 'approx' : 'atmost');

// ---- units ----
const PERIOD: Record<string, string> = { month: 'month', months: 'month', mo: 'month', year: 'year', years: 'year', yr: 'year', yrs: 'year', day: 'day', days: 'day', week: 'week', weeks: 'week', wk: 'week', hour: 'hour', hours: 'hour', hr: 'hour', hrs: 'hour', minute: 'minute', minutes: 'minute', min: 'minute', second: 'second', seconds: 'second', sec: 'second', quarter: 'quarter' };
const TIME_WORDS = 'month|months|year|years|day|days|week|weeks|hour|hours|minute|minutes|second|seconds|mo|yr|wk|hr';
const PER = new RegExp(`\\s?(?:\\/\\s?|per\\s+|(?:a|an|each|every)\\s+(?=(?:${TIME_WORDS})\\b))([A-Za-z]+)`, 'iy');
const CUR_SYMBOL: Record<string, string> = { $: 'USD', 'US$': 'USD', 'CA$': 'CAD', 'C$': 'CAD', 'AU$': 'AUD', 'A$': 'AUD', 'NZ$': 'NZD', 'HK$': 'HKD', 'S$': 'SGD', '€': 'EUR', '£': 'GBP', '¥': 'YEN', '₹': 'INR' };
const MONEY_WORDS: [RegExp, string][] = [
  [/\s?(?:US|U\.S\.)\s+dollars?(?![A-Za-z])/iy, 'USD'], [/\s?canadian\s+dollars?(?![A-Za-z])/iy, 'CAD'], [/\s?australian\s+dollars?(?![A-Za-z])/iy, 'AUD'],
  [/\s?(?:dollars?|bucks?|USD)(?![A-Za-z])/iy, 'USD'], [/\s?CAD(?![A-Za-z])/y, 'CAD'], [/\s?AUD(?![A-Za-z])/y, 'AUD'],
  [/\s?(?:euros?|EUR)(?![A-Za-z])/iy, 'EUR'], [/\s?(?:pounds?\s+sterling|GBP)(?![A-Za-z])/iy, 'GBP'], [/\s?(?:yen|JPY)(?![A-Za-z])/iy, 'JPY'],
  [/\s?(?:yuan|RMB|CNY)(?![A-Za-z])/iy, 'CNY'], [/\s?(?:rupees?|INR)(?![A-Za-z])/iy, 'INR'], [/\s?(?:francs?|CHF)(?![A-Za-z])/iy, 'CHF'],
];
const UNITS: [RegExp, string][] = [
  [/[\s-]?(?:square|sq\.?)\s?(?:feet|foot|ft)(?![A-Za-z])/iy, 'sqft'], [/[\s-]?(?:square|sq\.?)\s?(?:metres?|meters?|m)(?![A-Za-z])/iy, 'sqm'],
  [/[\s-]?(?:square|sq\.?)\s?(?:kilomet(?:re|er)s?|km)(?![A-Za-z])/iy, 'sqkm'], [/[\s-]?(?:square|sq\.?)\s?(?:miles?|mi)(?![A-Za-z])/iy, 'sqmi'],
  [/\s?ft²/y, 'sqft'], [/\s?m²/y, 'sqm'], [/\s?km²/y, 'sqkm'], [/[\s-]?acres?(?![A-Za-z])/iy, 'acre'], [/[\s-]?(?:hectares?|ha)(?![A-Za-z])/iy, 'ha'],
  [/\s?(?:mph|miles\s+per\s+hour)(?![A-Za-z])/iy, 'mph'], [/\s?(?:km\/h|kph|kmh)(?![A-Za-z])/iy, 'kmh'],
  [/\s?°\s?C(?![A-Za-z])/y, 'C'], [/\s?°\s?F(?![A-Za-z])/y, 'F'], [/\s?degrees?\s+(?:celsius|centigrade|C)(?![A-Za-z])/iy, 'C'], [/\s?degrees?\s+(?:fahrenheit|F)(?![A-Za-z])/iy, 'F'],
  [/\s?(?:celsius)(?![A-Za-z])/iy, 'C'], [/\s?(?:fahrenheit)(?![A-Za-z])/iy, 'F'], [/\s?(?:degrees?|°)(?![A-Za-z])/iy, 'deg'],
  [/[\s-]?kilomet(?:re|er)s?(?![A-Za-z])|[\s-]?kms?(?![A-Za-z])/iy, 'km'], [/[\s-]?(?:miles?|mi)(?![A-Za-z])/iy, 'mile'],
  [/[\s-]?centimet(?:re|er)s?(?![A-Za-z])|\s?cm(?![A-Za-z])/iy, 'cm'], [/[\s-]?millimet(?:re|er)s?(?![A-Za-z])|\s?mm(?![A-Za-z])/iy, 'mm'],
  [/[\s-]?(?:metres?|meters?)(?![A-Za-z])/iy, 'm'], [/\sm(?![A-Za-z])/y, 'm'], [/[\s-]?(?:f(?:ee|oo)t|ft)(?![A-Za-z])/iy, 'ft'], [/[\s-]?(?:yards?|yds?)(?![A-Za-z])/iy, 'yd'],
  [/[\s-]?inch(?:es)?(?![A-Za-z])/iy, 'inch'],
  [/[\s-]?(?:kilogram(?:me)?s?|kilos?|kgs?)(?![A-Za-z])/iy, 'kg'], [/[\s-]?(?:grams?|grammes?|gm)(?![A-Za-z])/iy, 'g'], [/\sg(?![A-Za-z])/y, 'g'], [/[\s-]?(?:pounds?|lbs?)(?![A-Za-z])/iy, 'lb'],
  [/[\s-]?(?:ounces?|oz)(?![A-Za-z])/iy, 'oz'], [/[\s-]?tonnes?(?![A-Za-z])/iy, 'tonne'], [/[\s-]?tons?(?![A-Za-z])/iy, 'ton'],
  [/[\s-]?(?:litres?|liters?)(?![A-Za-z])/iy, 'l'], [/\s?ml(?![A-Za-z])/iy, 'ml'], [/[\s-]?gallons?(?![A-Za-z])/iy, 'gal'],
  [/[\s-]?(?:seconds?|secs?)(?![A-Za-z])/iy, 'second'], [/[\s-]?(?:minutes?|mins?)(?![A-Za-z])/iy, 'minute'], [/[\s-]?(?:hours?|hrs?)(?![A-Za-z])/iy, 'hour'],
  [/[\s-]?days?(?![A-Za-z])/iy, 'day'], [/[\s-]?(?:weeks?|wks?)(?![A-Za-z])/iy, 'week'], [/[\s-]?(?:months?|mos?)(?![A-Za-z])/iy, 'month'],
  [/[\s-]?(?:years?|yrs?)(?![A-Za-z])/iy, 'year'], [/[\s-]?decades?(?![A-Za-z])/iy, 'decade'], [/[\s-]?centur(?:y|ies)(?![A-Za-z])/iy, 'century'],
  [/\s?(?:bits?|bytes?)(?![A-Za-z])/iy, 'bit'],
  [/×|x(?![A-Za-z])/y, 'x'], [/(?:st|nd|rd|th)(?![A-Za-z])/iy, 'ord'],
];
const DIGITAL = /\s?([KMGTPkmgtp])([Bb])(ps)?(?![A-Za-z])/y;
const DIGITAL_WORDS: [RegExp, string][] = [[/\s?(kilo|mega|giga|tera|peta)(bytes?|bits?)(?![A-Za-z])/iy, 'w']];
const PCT = /\s?(?:percentage\s+points?|percent\s+points?|ppts?|pp|basis\s+points?|bps)(?![A-Za-z])|\s?(?:%|percent(?:age)?(?![A-Za-z])|per\s?cent(?![A-Za-z])|pct(?![A-Za-z]))/iy;
const MAG_ATT = /(?:bn|mn|tn|k|m|b)(?![A-Za-z])/iy;
const MAG_SP = /\s(?:thousand|million|billion|trillion|hundred|bn|mn|tn|mln)(?![A-Za-z])/iy;
const MAG_VAL: Record<string, number> = { k: 1e3, thousand: 1e3, m: 1e6, mn: 1e6, mln: 1e6, million: 1e6, b: 1e9, bn: 1e9, billion: 1e9, t: 1e12, tn: 1e12, trillion: 1e12, hundred: 100 };

interface After { len: number; factor: number; unit: string; cur: string; per: string; qual: string; pct: '' | 'pct' | 'pp' | 'bps'; ord: boolean; read: boolean }
const sticky = (re: RegExp, s: string, at: number): RegExpExecArray | null => { re.lastIndex = at; return re.exec(s); };

/** What follows a number: a magnitude (million, k), a percent, a currency word or a unit, a period ("per month"), a qualifier ("or more"). */
function readAfter(s: string, at: number, haveCur: boolean): After {
  const r: After = { len: 0, factor: 1, unit: '', cur: '', per: '', qual: '', pct: '', ord: false, read: false };
  let p = at;
  const att = sticky(MAG_ATT, s, p) ?? sticky(MAG_SP, s, p);
  if (att) { r.factor = MAG_VAL[att[0].trim().toLowerCase()] ?? 1; p += att[0].length; r.read = true; }
  const pct = sticky(PCT, s, p);
  if (pct) {
    const t = pct[0].toLowerCase();
    r.pct = /basis|bps/.test(t) ? 'bps' : /point|pp/.test(t) ? 'pp' : 'pct';
    p += pct[0].length; r.read = true;
  } else {
    let got = false;
    for (const [re, code] of MONEY_WORDS) { const m = sticky(re, s, p); if (m) { r.cur = code; p += m[0].length; got = true; break; } }
    if (!got) {
      const cents = sticky(/\s?(?:cents?|¢)(?![A-Za-z])/iy, s, p);
      if (cents) { r.cur = 'USD'; r.unit = 'cent'; p += cents[0].length; got = true; }
    }
    if (!got) {
      const d = sticky(DIGITAL, s, p);
      if (d) { r.unit = `${(d[1] as string).toUpperCase()}${d[2] === 'B' ? 'B' : 'b'}${d[3] ?? ''}`; p += d[0].length; got = true; }
    }
    if (!got) {
      const dw = sticky(DIGITAL_WORDS[0]![0], s, p);
      if (dw) { r.unit = `${(dw[1] as string)[0]!.toUpperCase()}${/byte/i.test(dw[2] as string) ? 'B' : 'b'}`; p += dw[0].length; got = true; }
    }
    if (!got) {
      for (const [re, code] of UNITS) {
        const m = sticky(re, s, p);
        if (!m) continue;
        if (code === 'lb' && haveCur) continue;
        if (code === 'ord') r.ord = true; else r.unit = code;
        p += m[0].length; got = true; break;
      }
    }
    if (got) r.read = true;
  }
  const per = sticky(PER, s, p);
  if (per && !r.ord) {
    const w = (per[1] as string).toLowerCase();
    if (w !== 'cent') { r.per = PERIOD[w] ?? stem(w); p += per[0].length; r.read = true; }
  }
  const qa = QUAL_AFTER.exec(s.slice(p, p + 24));
  if (qa) { r.qual = qualAfterClass((qa[1] ?? qa[2] ?? qa[0]).trim().toLowerCase()); p += qa[0].length; r.read = true; }
  r.len = p - at;
  return r;
}

const rnd = (x: number): number => Number(x.toPrecision(12));
const fmt = (x: number): string => String(rnd(x));

/** Words and punctuation between two facts, read for the nearest content word. Punctuation ends the search. */
function wordAfter(gap: string): string | null {
  let seen = 0;
  for (const t of gap.match(/[A-Za-z][A-Za-z'’-]*|[,;:.!?()\[\]"“”]/g) ?? []) {
    if (/^[,;:.!?()\[\]"“”]$/.test(t)) return null;
    if (isAnchor(t.toLowerCase())) return stem(t.toLowerCase());
    if (++seen >= 3) return null;
  }
  return null;
}
function wordBefore(gap: string): string | null {
  let seen = 0;
  const toks = gap.match(/[A-Za-z][A-Za-z'’-]*|[,;:.!?()\[\]"“”]/g) ?? [];
  for (let i = toks.length - 1; i >= 0; i--) {
    const t = toks[i] as string;
    if (/^[,;:.!?()\[\]"“”]$/.test(t)) return null;
    if (isAnchor(t.toLowerCase())) return stem(t.toLowerCase());
    if (++seen >= 3) return null;
  }
  return null;
}

type Raw = Omit<Fact, 'before' | 'after'> & { amb?: boolean; cur?: string; unit?: string; qual?: string; sub?: string };

/** All facts of a sentence. Dates (the engine reads them), then the special forms, then plain numbers and number words. */
export function extractFacts(sentence: string): Extracted {
  let work = sentence.replace(/\u00a0/g, ' ');
  const raw: Raw[] = [];
  const flags: string[] = [];
  const mask = (s: number, e: number): void => { work = work.slice(0, s) + ' '.repeat(e - s) + work.slice(e); };
  const add = (f: Raw): void => { raw.push(f); mask(f.start, f.end); };
  const mk = (s: number, e: number, kind: string, key: string, vals: number[], soft = false, extra: Partial<Raw> = {}): Raw => ({ text: sentence.slice(s, e).trim(), kind, key, vals: vals.map(Math.abs), soft, start: s, end: e, ...extra });

  // 1. Calendar dates.
  const { dates } = extractDates(work);
  for (const d of dates) {
    const raw0 = work.slice(d.index, d.index + d.text.length + 1);
    const end = d.index + (raw0.endsWith('.') && !d.text.endsWith('.') && raw0.length > d.text.length ? d.text.length : d.text.length);
    add(mk(d.index, end, 'date', `date|${d.text.toLowerCase()}`, [], false));
  }
  if (!/\d|\b(?:zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|million|billion|trillion|dozen|half|third|thirds|quarter|quarters|double|doubled|twice|triple|tripled|treble|halved|hundreds|thousands|millions|billions|dozens|tens|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b|\b(?:January|February|March|April|May|June|July|August|September|October|November|December)\b/i.test(work)) {
    return { facts: raw.map((r) => ({ ...r, before: null, after: null })), flags, periods: '', rest: work, numbers: [], dates: [] };
  }

  // 2. Phone numbers and version strings are identities, not quantities.
  for (const m of work.matchAll(/(?<![\w.])(?:\+\d[\d\s().-]{6,}\d|\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4})(?![\w])/g)) add(mk(m.index, m.index + m[0].length, 'tok', `tok|${m[0].replace(/\D/g, '')}`, [], true));
  for (const m of work.matchAll(/(?<![\w.])\d+(?:\.\d+){2,}(?![\w.]\d)(?!\w)/g)) {
    if (/^\d{1,3}(?:\.\d{3}){2,}$/.test(m[0])) { flags.push(`${m[0]} can be read two ways (1.000.000 in some countries is a million)`); add(mk(m.index, m.index + m[0].length, 'amb', `amb|${m[0]}`, [], true, { amb: true })); }
    else add(mk(m.index, m.index + m[0].length, 'tok', `tok|${m[0]}`, [], true));
  }

  // 3. Quarters, halves, fiscal years.
  const ORD_N: Record<string, number> = { first: 1, second: 2, third: 3, fourth: 4, '1st': 1, '2nd': 2, '3rd': 3, '4th': 4 };
  for (const m of work.matchAll(/\bQ([1-4])\b(?:[\s-]*(?:of\s+)?((?:19|20)\d\d)(?!\d)|['’](\d\d)(?!\d))?/g)) {
    const y = m[2] ?? (m[3] ? `20${m[3]}` : '');
    add(mk(m.index, m.index + m[0].length, 'quarter', `quarter||${m[1]}:${y}`, [], true));
  }
  for (const m of work.matchAll(/\b(first|second|third|fourth|1st|2nd|3rd|4th)[\s-]+quarter\b(?:\s+(?:of\s+)?((?:19|20)\d\d)(?!\d))?/gi)) {
    add(mk(m.index, m.index + m[0].length, 'quarter', `quarter||${ORD_N[(m[1] as string).toLowerCase()]}:${m[2] ?? ''}`, [], true));
  }
  for (const m of work.matchAll(/\bH([12])\b(?:[\s-]*(?:of\s+)?((?:19|20)\d\d)(?!\d)|['’](\d\d)(?!\d))?/g)) {
    const y = m[2] ?? (m[3] ? `20${m[3]}` : '');
    add(mk(m.index, m.index + m[0].length, 'half', `half||${m[1]}:${y}`, [], true));
  }
  for (const m of work.matchAll(/\b(first|second)[\s-]+half\b(?:\s+(?:of\s+)?((?:19|20)\d\d)(?!\d))?/gi)) {
    add(mk(m.index, m.index + m[0].length, 'half', `half||${(m[1] as string).toLowerCase() === 'first' ? 1 : 2}:${m[2] ?? ''}`, [], true));
  }
  for (const m of work.matchAll(/\b(?:FY|fiscal(?:\s+year)?)\s?((?:19|20)?\d\d)(?!\d)/gi)) {
    const y = (m[1] as string).length === 2 ? `20${m[1]}` : (m[1] as string);
    add(mk(m.index, m.index + m[0].length, 'fy', `fy||${y}`, [Number(y)], true));
  }

  // 4. Decades: 1980s, 1980's, 80s, '80s.
  for (const m of work.matchAll(/(?<![\w.,$€£])['’]?((?:1[5-9]|20)\d0|\d0)['’]?s(?![A-Za-z])/g)) add(mk(m.index, m.index + m[0].length, 'decade', `decade||${m[1]}`, [Number(m[1])], true));

  // 5. Fractions, multiples and vague amounts in words or with a slash.
  for (const m of work.matchAll(/\b(?:(a|one|two|three|four|five|six|seven|eight|nine)\s+)?(halves|half|thirds?|quarters?|fourths?|fifths?|sixths?|sevenths?|eighths?|ninths?|tenths?)\b/gi)) {
    const w = (m[2] as string).toLowerCase();
    if (!m[1] && w !== 'half') continue;
    if (!m[1] && w === 'half' && /\bhalf[\s-]+(?:year|term|time|price|hour)\b/i.test(work.slice(m.index, m.index + 16))) { /* still a fraction word: keep */ }
    const n = m[1] ? ({ a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 } as Record<string, number>)[(m[1] as string).toLowerCase()] as number : 1;
    const v = n / (FRACTION_DEN[w] as number);
    add(mk(m.index, m.index + m[0].length, 'frac', `frac||${fmt(v)}`, [v], true));
  }
  for (const m of work.matchAll(/(?<![\w.\/])(\d{1,3})\s?\/\s?(\d{1,3})(?![\w\/])/g)) add(mk(m.index, m.index + m[0].length, 'frac', `slash||${Number(m[1])}/${Number(m[2])}`, [Number(m[1]), Number(m[2])], true));
  for (const m of work.matchAll(/\b(double|doubled|doubles|doubling|twice|triple|tripled|triples|tripling|treble|trebled|quadruple|quadrupled|halved)\b/gi)) add(mk(m.index, m.index + m[0].length, 'mult', `mult||${MULT_WORDS[(m[1] as string).toLowerCase()]}`, [MULT_WORDS[(m[1] as string).toLowerCase()] as number], true));
  for (const m of work.matchAll(/\b(hundreds|thousands|millions|billions|dozens|tens|scores)\s+of\b/gi)) add(mk(m.index, m.index + m[1]!.length, 'vague', `vague||${(m[1] as string).toLowerCase()}`, [], true));

  // 6. Numbers written two ways: 7,5  1.000  1.000.000  1 000  1'000.
  for (const m of work.matchAll(/(?<![\w.,])(?:\d{1,3}(?:[ \u202f]\d{3})+|\d{1,3}(?:'\d{3})+|[1-9]\d{0,2}\.\d{3}(?![\d.])(?!,\d)|\d+,\d{1,2}(?![\d,]))(?![\w])/g)) {
    const t = m[0];
    let vals: number[] = [];
    if (/^\d+,\d{1,2}$/.test(t)) vals = [Number(t.replace(',', '.')), Number(t.replace(',', ''))];
    else if (/^[1-9]\d{0,2}\.\d{3}$/.test(t)) vals = [Number(t), Number(t.replace('.', ''))];
    else vals = [Number(t.replace(/[ \u202f']/g, ''))];
    // "1,500" and "12,345" (comma then exactly three digits) are plain thousands and are read below, not here.
    if (/^\d{1,3},\d{3}$/.test(t)) continue;
    flags.push(`${t} can be read two ways (decimal or thousands)`);
    add(mk(m.index, m.index + t.length, 'amb', `amb|${t}`, vals, true, { amb: true }));
  }

  // 7. Letters glued to digits that are not a unit: GPT-4, B2B, S23, H2O. The whole token is compared as written.
  for (const m of work.matchAll(/(?<![\w.])(?:[A-Za-z][A-Za-z]*-\d+[A-Za-z0-9]*|[A-Za-z]+\d+[A-Za-z0-9]*)(?![\w])/g)) add(mk(m.index, m.index + m[0].length, 'tok', `tok|${m[0].toLowerCase()}`, [], true));

  // 8. Numbers with digits.
  const DIGIT = /(?<![\w.,])(?:(?<sign>[-\u2212])(?=[$€£¥₹\d]))?(?:(?<cur>(?:US|CA|AU|NZ|HK|[ACS])?\$|[€£¥₹])\s?)?(?<num>\d{1,3}(?:,\d{3})+|\d+)(?<dec>\.\d+)?/g;
  const numeric: Raw[] = [];
  for (const m of work.matchAll(DIGIT)) {
    const g = m.groups as Record<string, string | undefined>;
    let start = m.index;
    let end = start + m[0].length;
    if (/[.,]\d/.test(work.slice(end, end + 2))) {
      // Part of a longer written number we do not read (12,34,567 or 1.234,56): kept whole, and CHECK BY HAND.
      const run = /\d[\d.,]*\d/y; run.lastIndex = start;
      const whole = run.exec(work)?.[0] ?? m[0];
      flags.push(`${whole} can be read more than one way`);
      numeric.push(mk(start, start + whole.length, 'amb', `amb|${whole}`, whole.split(/[.,]/).map(Number).filter(Number.isFinite), true, { amb: true }));
      continue;
    }
    let value = Number((g.num as string).replace(/,/g, '') + (g.dec ?? ''));
    if (!Number.isFinite(value)) continue;
    let neg = !!g.sign;
    const beforeText = work.slice(Math.max(0, start - 40), start);
    const mi = /(?:^|\s)(?:minus|negative)\s+$/i.exec(beforeText);
    if (mi) { neg = true; start -= mi[0].length - (/^\s/.test(mi[0]) ? 1 : 0); }
    const cur0 = g.cur ? (CUR_SYMBOL[g.cur] ?? 'USD') : '';
    const after = readAfter(work, end, !!g.cur);
    const next = work[end + after.len] ?? '';
    const trailing = work.slice(end, end + after.len);
    if (!after.read && /^[A-Za-z]/.test(work.slice(end, end + 1))) continue; // "5G", "3D": left for the token pass
    if (/^[A-Za-z]/.test(next) && after.len > 0 && /[A-Za-z]$/.test(trailing) && !after.read) continue;
    end += after.len;
    value *= after.factor;
    let kind = 'num';
    let cur = cur0 || after.cur;
    let unit = after.unit;
    if (after.pct) kind = after.pct;
    else if (cur) kind = 'money';
    if (unit === 'cent') { value /= 100; unit = ''; }
    if (after.ord) { kind = 'ord'; }
    // A label that numbers a list or a step: "Step 3", "version 2", "day 3", "page 12".
    let label = '';
    const lm = kind === 'num' && !unit && !cur ? LABEL_BEFORE.exec(beforeText) : null;
    if (lm) { label = (lm[1] as string).toLowerCase().replace(/s$/, ''); start -= lm[0].length; }
    const startOfSentence = /^\s*$/.test(work.slice(0, start));
    if (label && startOfSentence && /^\s*[.:)]/.test(work.slice(end))) { mask(start, end); continue; } // "Step 3." at the start of a line
    if (!label && startOfSentence && /^\s*[.)]\s/.test(work.slice(end)) && !after.read && !g.cur) { mask(start, end); continue; } // "3. " list marker
    // A bare number after a capitalised word is part of a name: "iPhone 15", "Windows 11", "Apollo 11".
    let name = '';
    if (!label && kind === 'num' && !unit && !cur && !after.per && !after.qual && after.factor === 1 && !g.dec && !g.num!.includes(',') && !(g.num!.length === 4 && value >= 1000 && value <= 2100)) {
      const nm = /(?:^|[\s(])([A-Z][A-Za-z]{2,})\s$/.exec(beforeText);
      if (nm && !NOT_NAME.has((nm[1] as string).toLowerCase())) { name = (nm[1] as string).toLowerCase(); start -= nm[0].length - (nm[0].startsWith(' ') || nm[0].startsWith('(') ? 1 : 0); }
    }
    // Qualifier before: about, more than, up to, at least...
    let qual = after.qual;
    if (!label && !name) {
      const pre = work.slice(Math.max(0, start - 30), start);
      for (const [re, cls] of QUAL_BEFORE) {
        const q = re.exec(pre);
        if (q) { qual = qual && qual !== cls ? `${cls}+${qual}` : cls; start -= q[0].length - (/^[\s(]/.test(q[0]) ? 1 : 0); break; }
      }
    }
    if (neg) value = -value;
    const vs = rnd(value);
    const per = after.per ? `per:${after.per}` : '';
    const cc = cur === 'YEN' ? 'YEN' : cur;
    let key: string;
    if (label) key = `label|${label}|${fmt(value)}`;
    else if (name) key = `name|${name}|${fmt(value)}`;
    else key = `${kind}|${cc}${unit ? ':' + unit : ''}|${per}|${qual}|${vs}`;
    const soft = !!name || kind === 'ord' || cur === 'YEN';
    numeric.push(mk(start, end, label ? 'label' : name ? 'name' : kind, key, [value], soft, { cur, unit, qual, sub: kind }));
  }
  for (const f of numeric) add(f);

  // 9. Token pass for digits glued to letters that are not a unit (5G, 3D, 10x10).
  for (const m of work.matchAll(/(?<![\w.])\d+[A-Za-z][A-Za-z0-9]*(?![\w])/g)) add(mk(m.index, m.index + m[0].length, 'tok', `tok|${m[0].toLowerCase()}`, [], true));

  // 10. Number words: "seven", "twenty thousand", "three hundred and fifty", "a dozen".
  const wre = new RegExp(WORD_NUM.source, 'gi');
  const hits = [...work.matchAll(wre)].map((m) => ({ w: m[0], start: m.index, end: m.index + m[0].length }));
  for (let i = 0; i < hits.length;) {
    let j = i;
    while (j + 1 < hits.length && /^(?:[\s-]+|\s+and\s+)$/i.test(work.slice((hits[j] as { end: number }).end, (hits[j + 1] as { start: number }).start))) j++;
    const run = hits.slice(i, j + 1);
    const first = run[0] as { w: string; start: number };
    const last = run[run.length - 1] as { end: number };
    const single = run.length === 1 && first.w.toLowerCase() === 'one';
    const beforeText = work.slice(Math.max(0, first.start - 30), first.start);
    const skipOne = single && !oneIsCount(beforeText, work.slice(last.end));
    let total = 0; let cur = 0; let any = false;
    for (const r of run) {
      const w = r.w.toLowerCase();
      if (w in SMALL) { cur += SMALL[w] as number; any = true; } else if (w === 'hundred') { cur = (cur || 1) * 100; any = true; } else if (w in MULT) { total += (cur || 1) * (MULT[w] as number); cur = 0; any = true; }
    }
    if (any && !skipOne) {
      let value = total + cur;
      let start = first.start;
      let end = last.end;
      const after = readAfter(work, end, false);
      end += after.len;
      value *= after.factor;
      let qual = after.qual;
      const pre = work.slice(Math.max(0, start - 30), start);
      for (const [re, cls] of QUAL_BEFORE) { const q = re.exec(pre); if (q) { qual = qual && qual !== cls ? `${cls}+${qual}` : cls; start -= q[0].length - (/^[\s(]/.test(q[0]) ? 1 : 0); break; } }
      const unit = after.unit === 'cent' ? '' : after.unit;
      if (after.unit === 'cent') value /= 100;
      const kind = after.pct ? after.pct : after.cur ? 'money' : 'num';
      const lab = LABEL_BEFORE.test(beforeText) && kind === 'num' && !unit;
      if (!lab) {
        add(mk(start, end, kind, `${kind}|${after.cur}${unit ? ':' + unit : ''}|${after.per ? 'per:' + after.per : ''}|${qual}|${rnd(value)}`, [value], false, { cur: after.cur, unit, qual, sub: kind }));
      }
    }
    i = j + 1;
  }
  // Ordinal words (third to tenth) and months, as soft facts.
  for (const m of work.matchAll(/\b(first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)\b/gi)) add(mk(m.index, m.index + m[0].length, 'ord', `ord||${ORD_WORDS[m[1]!.toLowerCase()]}`, [ORD_WORDS[m[1]!.toLowerCase()] as number], true));
  for (const m of work.matchAll(/\b(January|February|March|April|May|June|July|August|September|October|November|December)\b/g)) add(mk(m.index, m.index + m[0].length, 'month', `month||${MONTHS.indexOf(m[1]!.toLowerCase())}`, [], true));
  for (const m of work.matchAll(/\b(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\b/g)) add(mk(m.index, m.index + m[0].length, 'month', `weekday||${m[1]!.toLowerCase()}`, [], true));
  // Roman numerals after a capitalised word (World War II, Henry VIII, Super Bowl LX is not read): soft facts, compared as written.
  for (const m of work.matchAll(/\b([A-Z][A-Za-z]{2,})\s+(X{1,3}(?:IX|IV|V?I{0,3})|IX|IV|V?I{1,3})(?![A-Za-z0-9.])/g)) {
    if (NOT_NAME.has((m[1] as string).toLowerCase())) continue;
    const at = m.index + m[0].length - (m[2] as string).length;
    add(mk(at, at + (m[2] as string).length, 'month', `roman||${m[2]}`, [], true));
  }

  // 11. Ranges (5 to 10, 2019-2021, between 5 and 10) and ratios (5 of 20).
  raw.sort((a, b) => a.start - b.start);
  const merged: Raw[] = [];
  for (let i = 0; i < raw.length; i++) {
    const a = raw[i] as Raw;
    const b = raw[i + 1];
    if (b && ['num', 'pct', 'money'].includes(a.sub ?? '') && a.sub === b.sub && (a.cur ?? '') === (b.cur ?? '')) {
      const gap = sentence.slice(a.end, (b as Raw).start);
      const bt = sentence.slice(Math.max(0, a.start - 12), a.start);
      const isRange = /^\s*(?:[-\u2013\u2014]|to|through|thru|until)\s*$/i.test(gap) || (/^\s+and\s+$/i.test(gap) && /\bbetween\s+$/i.test(bt));
      const isRatio = a.sub === 'num' && !a.unit && /^\s+(?:of|out\s+of)\s+$/i.test(gap);
      const second = b as Raw;
      if ((isRange || isRatio) && (a.unit === second.unit || !a.unit || isRatio) && !a.key.startsWith('label') && !second.key.startsWith('label')) {
        const v1 = (a.vals[0] as number);
        let v2 = (second.vals[0] as number);
        let yr = false;
        if (isRange && /^\d{4}$/.test(a.text.replace(/\D/g, '')) && a.vals[0]! >= 1000 && a.vals[0]! <= 2100 && !a.unit && a.sub === 'num') {
          yr = true;
          if (v2 < 100 && /^\d\d$/.test(second.text.trim())) { v2 = Math.floor(v1 / 100) * 100 + v2; if (v2 < v1) v2 += 100; }
        }
        const unit = second.unit || a.unit || '';
        const per = /per:(\w+)/.exec(second.key)?.[1] ?? /per:(\w+)/.exec(a.key)?.[1] ?? '';
        const qual = a.qual || '';
        const sub = a.sub as string;
        const tag = isRatio ? 'ratio' : `range:${yr ? 'year' : sub}`;
        const text = sentence.slice(a.start, second.end).trim();
        merged.push({ text, kind: isRatio ? 'ratio' : 'range', key: `${tag}|${a.cur ?? ''}${unit ? ':' + unit : ''}|${per ? 'per:' + per : ''}|${qual}|${fmt(v1)}~${fmt(v2)}`, vals: [Math.abs(v1), Math.abs(v2)], soft: false, start: a.start, end: second.end, sub: tag });
        i++;
        continue;
      }
    }
    merged.push(a);
  }

  // 12. Anchors: the nearest content word before and after each fact, inside the gap to the next fact.
  const facts: Fact[] = merged.map((f, i) => {
    const prevEnd = i > 0 ? (merged[i - 1] as Raw).end : 0;
    const nextStart = i + 1 < merged.length ? (merged[i + 1] as Raw).start : sentence.length;
    const { amb: _a, cur: _c, unit: _u, qual: _q, sub: _s, ...rest } = f;
    return { ...rest, before: wordBefore(sentence.slice(prevEnd, f.start)), after: wordAfter(sentence.slice(f.end, nextStart)) };
  });
  let rest = sentence;
  for (const f of merged) rest = rest.slice(0, f.start) + ' '.repeat(f.end - f.start) + rest.slice(f.end);
  if (facts.some((f) => f.key.startsWith('money|USD') || f.key.startsWith('money|YEN'))) {
    if (/\b(?:canadian|australian|new zealand|hong kong|singapore|mexican|taiwan|chilean|colombian)\b/i.test(sentence)) flags.push('the dollar sign could mean a dollar other than the US dollar');
    if (facts.some((f) => f.key.startsWith('money|YEN'))) flags.push('the yen sign is also used for the yuan');
  }
  const periodSet = new Set<string>();
  for (const m of sentence.toLowerCase().matchAll(/\b(?:per|each|every)\s+(month|year|day|week|hour|minute|second|seat|user|person|employee|unit|item|license|licence|customer|head|capita|share|click|visit|session)s?\b|\b(monthly|yearly|annually|weekly|daily|hourly|quarterly)\b|\d\s?\/\s?(mo|month|yr|year|day|week|hr|hour)\b|\d\s*(?:a|an)\s+(month|year|day|week|hour)\b/g)) {
    const w = m[1] ?? m[2] ?? m[3] ?? m[4] ?? '';
    const map: Record<string, string> = { monthly: 'month', yearly: 'year', annually: 'year', weekly: 'week', daily: 'day', hourly: 'hour', quarterly: 'quarter', mo: 'month', yr: 'year', hr: 'hour' };
    periodSet.add(map[w] ?? w);
  }
  const numbers = facts.filter((f) => f.kind !== 'date');
  return { facts, flags: [...new Set(flags)], periods: [...periodSet].sort().join(','), rest, numbers, dates: facts.filter((f) => f.kind === 'date').map((f) => f.text) };
}

/** "one" is a count only when a noun follows ("one office"), never in "one of the", "no one", "the one", "one another". */
function oneIsCount(before: string, after: string): boolean {
  if (/^\s+(?:in|out\s+of|of\s+every)\s+(?:\d|(?:two|three|four|five|six|seven|eight|nine|ten|twelve|twenty|hundred|thousand|a\s+hundred|a\s+thousand)\b)/i.test(after)) return true; // "one in five"
  if (/\b(?:no|any|every|each|the|which|this|that|whose|at|some|some\s*one|any\s*one|every\s*one|no\s*one)\s*$/i.test(before)) return false;
  const next = /^\s+([a-z']+)/i.exec(after)?.[1]?.toLowerCase();
  if (!next) return false;
  return !/^(of|another|or|and|can|could|should|must|may|might|will|would|who|that|which|is|was|has|had|thing|way|day|time|more|less|to|in|on|at|for|by|with|else|such|only|big|good|great|main|key)$/.test(next) && /^(?!.*'s$)[a-z]+$/.test(next);
}

/** The older view some callers use: numbers, and dates as written. */
export function extractNumbers(sentence: string): { numbers: Fact[]; dates: string[] } {
  const { numbers, dates } = extractFacts(sentence);
  return { numbers, dates };
}
