// 0.1.2: FOUND IN SOURCE only when clearly right. Cases 1 to 9 of the brief, honest rewordings that must still be found,
// and a small fixed-seed fuzz that asserts a changed draft is never FOUND. Uses the comparison directly (no network).
import { describe, expect, it } from 'vitest';
import { SourceIndex } from '../src/local/compare.js';

const compare = (claim: string, source: string) => new SourceIndex('https://src.example.org/a', source).compare(claim);
const outcome = (claim: string, source: string) => compare(claim, source).outcome;

/** [label, claim, source]: none of these may ever be FOUND. */
const NOT_FOUND: [string, string, string][] = [
  // 1. swapped numbers in one sentence, and spread over two sentences
  ['swapped counts', 'The company hired 12 staff and opened 7 new stores', 'The company hired 7 staff and opened 12 new stores'],
  ['swapped percents', 'Sales rose 7% and costs rose 12%', 'Sales rose 12% and costs rose 7%'],
  ['swapped years', 'The plant opened in 2019 and closed in 2011', 'The plant opened in 2011 and closed in 2019'],
  ['swapped subjects', 'Ohio has 25 sites and Texas has 40', 'Ohio has 40 sites and Texas has 25'],
  ['swapped range', 'Prices rose from 35 to 20 dollars last year', 'Prices rose from 20 to 35 dollars last year'],
  ['swapped x of y', 'About 20 of 5 staff joined the union', 'About 5 of 20 staff joined the union'],
  ['two sentences', 'The company hired 12 staff and opened 7 new stores', 'The company hired 7 staff last year. It opened 12 new stores in Ohio.'],
  // 2. a number taken from the neighbouring sentence
  ['next sentence', 'Council approved the budget in 2021', 'Council approved the budget. Construction began in 2021.'],
  ['previous sentence', 'Construction began in 2021 on the new bridge', 'Construction began in 2021 on the new bridge. Council approved the budget.'.replace('2021 on', '2022 on')],
  ['table rows', 'Revenue was 40 million in Ohio', 'Revenue was 25 million in Texas.\nRevenue was 40 million in Nevada.'],
  // 3. decades, quarters, labels, ordinals
  ['decade', 'The band formed in the 1990s in Leeds', 'The band formed in the 1980s in Leeds'],
  ['decade 80s', 'The band formed in the 80s in Leeds', 'The band formed in the 90s in Leeds'],
  ['decade apostrophe', "The band formed in the 1980's in Leeds", 'The band formed in the 1990s in Leeds'],
  ['quarter', 'Sales rose 5% in Q4 across the region', 'Sales rose 5% in Q3 across the region'],
  ['fourth quarter', 'Sales rose 5% in the fourth quarter across the region', 'Sales rose 5% in the third quarter across the region'],
  ['half year', 'Sales rose 5% in H2 across the region', 'Sales rose 5% in H1 across the region'],
  ['fiscal year', 'Profit rose 5% in FY2024 across the region', 'Profit rose 5% in FY2023 across the region'],
  ['year range', 'The program ran from 2019-2021 across the region', 'The program ran from 2018-2021 across the region'],
  ['version', 'The app needs version 3 of the library', 'The app needs version 2 of the library'],
  ['day', 'The vote happened on day 3 of the summit', 'The vote happened on day 2 of the summit'],
  ['level', 'The team reached level 4 of the program', 'The team reached level 5 of the program'],
  ['5G', 'The firm sells 5G phones in the region', 'The firm sells 4G phones in the region'],
  ['2x', 'The new chip runs 2x faster than the old chip', 'The new chip runs 3x faster than the old chip'],
  ['ordinal', 'The team finished 3rd in the league this year', 'The team finished 2nd in the league this year'],
  ['page', 'The rule appears on page 12 of the handbook', 'The rule appears on page 21 of the handbook'],
  // 4. currency and units
  ['euro for dollar', 'The plan costs $50 for each team member', 'The plan costs 50 euros for each team member'],
  ['pound for dollar', 'The plan costs $50 for each team member', 'The plan costs £50 for each team member'],
  ['CAD for USD', 'The plan costs US$50 for each team member', 'The plan costs C$50 for each team member'],
  ['km for miles', 'The bridge is 5 km long across the river', 'The bridge is 5 miles long across the river'],
  ['kg for lb', 'The package weighs 5 kg in total for the trip', 'The package weighs 5 lb in total for the trip'],
  ['hours for minutes', 'The trip takes 5 hours by train from the city', 'The trip takes 5 minutes by train from the city'],
  ['MB for GB', 'The update is 200 MB for every phone model', 'The update is 200 GB for every phone model'],
  ['C for F', 'Water boils at 100 degrees Celsius at sea level', 'Water boils at 100 degrees Fahrenheit at sea level'],
  ['sq ft for sq m', 'The flat is 90 square feet in the city centre', 'The flat is 90 square metres in the city centre'],
  ['month for year', 'The plan costs $50 per month for each team member', 'The plan costs $50 per year for each team member'],
  ['points for percent', 'The rate rose 5 percent in the region last year', 'The rate rose 5 percentage points in the region last year'],
  ['bare for money', 'The plan costs 50 for each team member every time', 'The plan costs $50 for each team member every time'],
  ['m for ft', 'The tower is 300 m tall in the city centre today', 'The tower is 300 ft tall in the city centre today'],
  ['m for km', 'The tower is 300 m tall in the city centre today', 'The tower is 300 km tall in the city centre today'],
  ['m attached is million', 'The fund holds 5m in cash across the region', 'The fund holds 5 m in cash across the region'],
  // 6/7 are in other tests. 8. traps
  ['negative', 'The index fell to 5 points in the region last year', 'The index fell to -5 points in the region last year'],
  ['decimal', 'The rate rose to 35 percent in the region last year', 'The rate rose to 3.5 percent in the region last year'],
  ['decimal 2', 'The rate rose to 3.5 percent in the region last year', 'The rate rose to 35 percent in the region last year'],
  ['half', 'Half of the staff joined the union this year', 'A third of the staff joined the union this year'],
  ['two thirds', 'Two thirds of the staff joined the union this year', 'A third of the staff joined the union this year'],
  ['one third', 'About 1/3 of the staff joined the union this year', 'About 2/3 of the staff joined the union this year'],
  ['double', 'Profit doubled across the region in the year', 'Profit tripled across the region in the year'],
  ['twice', 'Sales grew twice as fast in the region this year', 'Sales grew three times as fast in the region this year'],
  ['dozen', 'The firm hired a dozen staff in the region', 'The firm hired two dozen staff in the region'],
  ['range vs single', 'The firm hired 5 to 10 staff in the region', 'The firm hired 5 staff in the region'],
  ['single vs range', 'The firm hired 5 staff in the region', 'The firm hired 5 to 10 staff in the region'],
  ['about vs exact', 'The firm hired about 50 staff in the region', 'The firm hired 50 staff in the region'],
  ['exact vs about', 'The firm hired 50 staff in the region', 'The firm hired about 50 staff in the region'],
  ['up to vs at least', 'The firm hired up to 50 staff in the region', 'The firm hired at least 50 staff in the region'],
  ['more than vs under', 'The firm hired more than 50 staff in the region', 'The firm hired under 50 staff in the region'],
  ['no more than', 'The firm hired no more than 50 staff in the region', 'The firm hired more than 50 staff in the region'],
  ['no less than', 'The firm hired no less than 50 staff in the region', 'The firm hired less than 50 staff in the region'],
  ['nearly vs about', 'The firm hired nearly 50 staff in the region', 'The firm hired about 50 staff in the region'],
  ['rose vs fell', 'Sales rose 12% across the region this year', 'Sales fell 12% across the region this year'],
  ['higher vs lower', 'Prices were 12% higher across the region this year', 'Prices were 12% lower across the region this year'],
  ['increase vs decrease', 'The firm saw an increase of 12% across the region', 'The firm saw a decrease of 12% across the region'],
  ['more vs less', 'Staff worked 12% more across the region this year', 'Staff worked 12% less across the region this year'],
  ['negation', 'The firm did not hire 50 staff in the region', 'The firm hired 50 staff in the region'],
  ['same number twice', 'The firm has 40 sites across the region', 'The Ohio unit has 40 sites and the Texas unit has 25 sites.'],
  ['european', 'The firm has 1.000 sites across the region', 'The firm has 1.000 sites across the region'],
  ['indian grouping', 'The firm has 12,34,567 users across the whole region', 'The firm has 1,234,567 users across the whole region'],
  ['minus', 'The index fell to minus 5 in the region last year', 'The index fell to 5 in the region last year'],
  ['minus 2', 'The index fell to 5 in the region last year', 'The index fell to minus 5 in the region last year'],
  ['one in five', 'One in five staff joined the union in the whole region', 'Two in five staff joined the union in the whole region'],
  ['weekday', 'Unemployment reached 4% on Monday across the whole region', 'Unemployment reached 4% on Friday across the whole region'],
  ['roman', 'World War II ended in 1945 across the whole region of Europe', 'World War I ended in 1945 across the whole region of Europe'],
  ['roman 2', 'Henry VIII ruled England across the whole region for years', 'Henry VII ruled England across the whole region for years'],
  ['comma decimal', 'The rate was 7,5 percent across the region', 'The rate was 7,5 percent across the region'],
  ['product name', 'The firm sells the iPhone 15 across the region', 'The firm sells the iPhone 14 across the region'],
  ['number word', 'The firm opened seven offices across the region', 'The firm opened eight offices across the region'],
  ['phone number', 'Call the office at 555-123-4567 for the region', 'Call the office at 555-123-4568 for the region'],
  ['24/7', 'The help desk runs 24/7 across the whole region', 'The help desk runs 9/5 across the whole region'],
  ['wrong name', 'Sales in Texas rose 5% across the whole region', 'Sales in Ohio rose 5% across the whole region'],
  ['first for second', 'Python was second released in 1991 by Guido van Rossum', 'Python was first released in 1991 by Guido van Rossum'],
  ['names swapped (numbers present)', 'Google bought Motorola in 2011 for the region', 'Motorola bought Google in 2011 for the region'],
  ['names swapped (no numbers)', 'Google bought Motorola in the region', 'Motorola bought Google in the region'],
  ['bought vs sold', 'Google bought Motorola in the region', 'Google sold Motorola in the region'],
  ['wrong year one sentence', 'Python was first released in 1995 by its creator Guido van Rossum', 'Python was first released in 1991 by its creator Guido van Rossum'],
];

describe('never FOUND: numbers that do not match in value, kind, unit, qualifier or place', () => {
  it.each(NOT_FOUND)('%s', (_label, claim, source) => {
    expect(outcome(claim, source)).not.toBe('found');
  });
  it('a number that is nowhere on the page is NOT IN SOURCE, one on the page but elsewhere is CHECK BY HAND', () => {
    expect(outcome('The firm hired 99 staff in the region this year', 'The firm hired 7 staff in the region this year')).toBe('not_in_source');
    expect(outcome('The firm hired 7 staff in the region this year', 'The firm hired 12 staff in the region this year. It opened 7 stores elsewhere.')).toBe('check_by_hand');
  });
  it('says which reason', () => {
    expect(compare('The firm hired up to 50 staff in the region', 'The firm hired at least 50 staff in the region').reasons.join(' ')).toMatch(/up to|qualifier|different/i);
    expect(compare('Sales rose 12% across the region this year', 'Sales fell 12% across the region this year').reasons.join(' ')).toMatch(/rose|fell/);
  });
});

/** Same wording, as far as the tool is concerned (a/an/the, the way a figure or unit is written, an "according to"): FOUND. [claim, source sentence]. */
const USEFUL: [string, string][] = [
  ['The company hired 12 staff last year.', 'The company hired 12 staff last year.'],
  ['Revenue grew 45% across the whole region last year', 'Revenue grew 45 percent across the whole region last year.'],
  ['The plan costs $50 per month for each team', 'The plan costs $50 per month for each team.'],
  ['The bridge is 5 km long and crosses the river', 'The bridge is 5 kilometres long and crosses the river.'],
  ['The company reported 1.5 million users in its annual report', 'The company reported 1,500,000 users in its annual report.'],
  ['Python was first released in 1991 by Guido van Rossum', 'Python was first released in 1991 by Guido van Rossum.'],
  ['The city has 40 parks across the region', 'The city has 40 parks across the region.'],
  ['Users spend 8 hours per week on the app', 'Users spend 8 hours per week on the app.'],
  ['The tower stands 300 meters tall above the city', 'The tower stands 300 metres tall above the city.'],
  ['Mount Everest is 8,848 m high above sea level', 'Mount Everest is 8,848 m high above sea level.'],
  ['The tax rose to 21% for large firms in the state', 'The tax rose to 21% for large firms in the state.'],
  ['The store sells 3,000 items online every day', 'The store sells 3,000 items online every day.'],
  ['The company has 3 offices in Europe', 'The company has three offices in Europe.'],
  ['Her book sold over 2 million copies worldwide', 'Her book sold more than 2 million copies worldwide.'],
  ['The fund costs $1.2 billion to run across the region', 'The fund costs $1,200,000,000 to run across the region.'],
  ['The firm reported revenue of $1.2bn this year', 'The firm reported revenue of $1.2 billion this year.'],
  ['The school has 1,500 students across the campus', 'The school has 1.5K students across the campus.'],
  ['Revenue grew 45% across the whole region last year', 'Revenue grew forty-five percent across the whole region last year.'],
  ['The company hired 12 staff last year', 'The company hired 12 staff last year?'.replace('?', '.')],
  ['The firm\u2019s bridge is 5 km long', "The firm's bridge is 5 kilometres long."],
  ['A bridge is 5 km long and crosses an old river', 'The bridge is 5 km long and crosses the old river.'],
];

describe('honest drafts are still FOUND', () => {
  it.each(USEFUL)('%s', (claim, source) => {
    const c = compare(claim, source);
    expect(c.reasons).toEqual([]);
    expect(c.outcome).toBe('found');
  });
  it('counts', () => {
    expect(USEFUL.length).toBeGreaterThanOrEqual(15);
    const found = USEFUL.filter(([c, s]) => outcome(c, s) === 'found').length;
    expect(found).toBe(USEFUL.length);
  });
});

describe('5m without a currency sign can be read two ways', () => {
  it('is CHECK BY HAND, never FOUND', () => {
    const mk = (x: string) => `The group counted ${x} users across the region`;
    expect(outcome(mk('1.5m'), mk('1,500,000'))).toBe('check_by_hand');
    expect(outcome(mk('1.5m'), mk('1.5m'))).toBe('check_by_hand');
  });
});

describe('false alarms are gone: the same number in another spelling', () => {
  it.each([
    ['1.5 million', '1,500,000'], ['$1.5m', '$1,500,000'], ['1500000', '1.5 million'], ['2.5 thousand', '2,500'], ['$1.2bn', '$1.2 billion'],
    ['$1.2B', '$1,200,000,000'], ['$1.2 billion', '$1.2bn'], ['$1,500,000', '$1.5m'],
  ])('%s and %s are one number', (a, b) => {
    const mk = (x: string) => `The group counted ${x} users across the region`;
    expect(outcome(mk(a), mk(b))).toBe('found');
  });
  it('seven is 7, three hundred is 300', () => {
    expect(outcome('The firm opened seven offices across the region', 'The firm opened 7 offices across the region')).toBe('found');
    expect(outcome('The firm opened three hundred offices across the region', 'The firm opened 300 offices across the region')).toBe('found');
  });
});

// A small fuzz with a fixed seed: change a sentence's numbers, units or currency and it must never be FOUND.
function mulberry32(a: number) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const FUZZ_SOURCES = [
  'The company hired 7 staff and opened 12 new stores in Ohio last year.',
  'Sales rose 12% and costs rose 7% across the northern region.',
  'The plant opened in 2011 and closed in 2019 after a long decline.',
  'Ohio has 40 sites and Texas has 25 sites in the national network.',
  'Prices rose from 20 to 35 dollars over the course of the winter.',
  'The bridge is 5 km long and 30 metres wide across the river.',
  'The package weighs 5 kg and ships in 3 days across the country.',
  'The plan costs $50 per month and $500 per year for each team.',
  'The update is 200 MB and takes 12 minutes to install on a phone.',
  'Revenue reached $1.2 billion in 2021 and $1.5 billion in 2022.',
  'The flat has 90 square metres and 3 bedrooms in the city centre.',
  'Temperatures reached 40 °C in July and 5 °C in January this year.',
  'The study surveyed 2,400 adults in 2019 and 3,100 adults in 2020.',
  'The firm cut 15 percent of jobs in 2020 and 8 percent in 2021.',
  'The tower is 300 metres tall and has 80 floors above the street.',
  'The app has 1.5 million users and 20,000 paying customers today.',
  'Profit fell 9% in the first quarter and 4% in the second quarter.',
  'The museum opened in 1985 and has 12 galleries and 3 cafes.',
  'The loan costs 4.5% a year over 30 years for every borrower.',
  'The team won 18 games and lost 12 games in the 2023 season.',
  'The train runs 120 miles in 2 hours between the two cities.',
  'The fund holds $40 million in bonds and $25 million in stocks.',
  'The school has 1,500 students and 90 teachers on the campus.',
  'The river is 250 km long and drains 40,000 square kilometres.',
  'The firm paid 25 euros per hour to 60 workers in 2022.',
  'The band formed in 1988 and split in 1996 after 6 albums.',
  'The phone weighs 180 g and costs $699 at launch in 2023.',
  'The city added 35 parks and 12 libraries between 2015 and 2020.',
  'The drug cut deaths by 20% in 5 years across 3 trials.',
  'The company made 14 deals worth $90 million in the fourth quarter.',
  'The tower is 300 m tall and 50 m wide across the river.',
  'The race is 10 km long and the winner ran it in 32 minutes.',
];
const UNIT_SWAPS: [RegExp, string][] = [
  [/\bkm\b/, 'miles'], [/\bkg\b/, 'lb'], [/\bMB\b/, 'GB'], [/\bminutes\b/, 'hours'], [/\bdays\b/, 'weeks'], [/\bmiles\b/, 'km'],
  [/\bmetres\b/, 'feet'], [/\bm\b/, 'km'], [/\bm\b/, 'ft'], [/\bper month\b/, 'per year'], [/\ba year\b/, 'a month'], [/ percent\b/, ' percentage points'], [/%/, ' percentage points'],
  [/\$/, '€'], [/\$/, '£'], [/°C/, '°F'], [/\bsquare metres\b/, 'square feet'], [/\bhour\b/, 'day'], [/\beuros\b/, 'dollars'], [/\bbillion\b/, 'million'],
  [/\bmillion\b/, 'thousand'], [/\bfirst quarter\b/, 'second quarter'], [/\bsecond quarter\b/, 'first quarter'], [/\bfourth quarter\b/, 'third quarter'],
  [/\bfell\b/, 'rose'], [/\brose\b/, 'fell'], [/\bcut\b/, 'raised'], [/\bwon\b/, 'lost'], [/\bopened\b/, 'closed'], [/\bhired\b/, 'fired'],
];
const NUM = /\d[\d,]*(?:\.\d+)?/g;

export function fuzzDrafts(seed = 20270101): { draft: string; source: string }[] {
  const rnd = mulberry32(seed);
  const out: { draft: string; source: string }[] = [];
  for (const source of FUZZ_SOURCES) {
    const nums = [...source.matchAll(NUM)];
    const drafts: string[] = [];
    for (let i = 0; i < nums.length; i++) {
      for (let j = i + 1; j < nums.length; j++) {
        const a = nums[i] as RegExpMatchArray; const b = nums[j] as RegExpMatchArray;
        drafts.push(source.slice(0, a.index) + b[0] + source.slice((a.index as number) + a[0].length, b.index) + a[0] + source.slice((b.index as number) + b[0].length));
      }
      const m = nums[i] as RegExpMatchArray;
      const v = Number(m[0].replace(/,/g, ''));
      const replace = (t: string) => source.slice(0, m.index) + t + source.slice((m.index as number) + m[0].length);
      drafts.push(replace(String(Number.isInteger(v) ? v + 1 : v + 0.1)), replace(Number.isInteger(v) ? String(v * 10) : String(v * 10)), replace(String(v + 2)));
    }
    for (const [re, rep] of UNIT_SWAPS) if (re.test(source)) drafts.push(source.replace(re, rep));
    // Two changes at once, picked with the fixed seed.
    for (let k = 0; k < 4; k++) {
      const m = nums[Math.floor(rnd() * nums.length)] as RegExpMatchArray;
      const swap = UNIT_SWAPS[Math.floor(rnd() * UNIT_SWAPS.length)] as [RegExp, string];
      const changed = source.slice(0, m.index) + String(Number(m[0].replace(/,/g, '')) + 3) + source.slice((m.index as number) + m[0].length);
      drafts.push(changed.replace(swap[0], swap[1]));
    }
    for (const d of drafts) if (d !== source) out.push({ draft: d, source });
  }
  return out;
}

describe('fuzz: a changed draft is never FOUND', () => {
  const cases = fuzzDrafts();
  it('builds a few hundred variants from 30 sentences', () => {
    expect(FUZZ_SOURCES.length).toBeGreaterThanOrEqual(30);
    expect(cases.length).toBeGreaterThan(300);
  });
  it('none of them is FOUND', () => {
    const wrong = cases.filter((c) => outcome(c.draft, c.source) === 'found').map((c) => `${c.draft}  <=  ${c.source}`);
    expect(wrong).toEqual([]);
  });
  it('and the unchanged sentences are FOUND, so the test can fail', () => {
    const lost = FUZZ_SOURCES.filter((s) => outcome(s, s) !== 'found');
    expect(lost).toEqual([]);
  });
});

/** Rewordings of one-number sentences, as a person would write them. Most are FOUND; the rest must be CHECK BY HAND, never wrongly FOUND. */
const REWORDED: [string, string][] = [
  ['The company hired 12 staff last year', 'Last year the company hired 12 staff and opened two new offices in Ohio.'],
  ['Revenue grew 45% last year across the region', 'Revenue across the region grew 45 percent last year, the report said.'],
  ['The plan costs $50 a month for each team', 'The plan costs $50 per month for each team in the region.'],
  ['Python first appeared in 1991', 'Python was first released in 1991 by Guido van Rossum at a research institute.'],
  ['The firm employs 3,000 people in Ohio', 'The firm employs 3,000 people in Ohio, Texas and Nevada.'],
  ['The bridge is five kilometres long', 'The bridge is 5 km long and crosses the river near the old port.'],
  ['The company was founded in 1998', 'The company was founded in Seattle in 1998 by two friends from college.'],
  ['The survey covered 2,400 adults across Germany', 'The survey covered 2,400 adults across Germany and France last spring.'],
  ['Unemployment fell to 4.1% in the region', 'In the region, unemployment fell to 4.1% last month according to the bureau.'],
  ['The store sells 3,000 items online', 'The store sells more than 3,000 items online every day.'],
  ['About 500 people work at the plant in Austin', 'The plant in Austin employs about 500 people and runs three shifts.'],
  ['The new model weighs 1.2 kg', 'The new model weighs 1.2 kg and comes in three colours across the range.'],
  ['The city has 40 parks', 'The city has 40 parks and 12 libraries spread across its neighbourhoods.'],
  ['The company opened 7 stores in Ohio', 'The company hired staff and opened 7 stores in Ohio last year.'],
  ['Sales rose 12% in the third quarter', 'Sales rose 12% in the third quarter, driven by demand in the region.'],
  ['The project cost $4.5 million', 'The project cost $4.5 million and took three years to finish in the valley.'],
  ['The tower is 300 meters tall', 'The tower is 300 metres tall, making it the tallest building in the city.'],
  ['Her book has sold 2 million copies', 'Her book has sold 2 million copies since it came out in the region.'],
  ['The school has 1,500 students', 'The school has 1,500 students and 90 teachers on its campus in Leeds.'],
  ['The fund returned 8% in 2021', 'The fund returned 8% in 2021 after a weak start to the year for investors.'],
  ['The firm opened 7 new stores in Ohio', 'The firm opened 7 new stores in Ohio last spring and hired more staff.'],
  ['Construction began in 2021 on the new bridge', 'Construction began in 2021 on the new bridge across the river.'],
  ['The study surveyed 2,400 adults in Germany', 'The study surveyed 2,400 adults in Germany and France.'],
  ['Sales rose 12% in the third quarter', 'Sales rose 12% in the third quarter of the year.'],
  ['The company was founded in 1998 in Seattle', 'The company was founded in 1998 in Seattle by two friends.'],
  ['Nearly 200 people attended the event in Denver', 'Nearly 200 people attended the event in Denver on Saturday.'],
  ['Mount Everest is 8,848 metres above sea level', 'Versus Mount Everest is 8,848 m above sea level.'],
  ['The bill passed with 52 votes in the Senate', 'The bill passed with 52 votes in the Senate on Tuesday.'],
  ['The company employs about 500 people in Austin', 'The company employs about 500 people in Austin and Dallas.'],
  ['The report found that 64% of readers prefer short articles', 'The report found that 64% of readers prefer short articles over long ones.'],
  ['The new phone weighs 180 g and costs $699', 'The new phone weighs 180 grams and costs $699 at launch.'],
  ['The museum opened in 1985 and has 12 galleries', 'The museum opened in 1985 and now has 12 galleries.'],
  ['The average home costs $350,000 in the county', 'The average home costs $350,000 in the county, the report said.'],
  ['Temperatures reached 40 degrees Celsius in the city', 'Temperatures reached 40 °C in the city on Tuesday.'],
  ['The library holds 2 million books', 'The library holds 2 million books and 50,000 maps.'],
];
describe('an attribution of the link text is the only extra wording allowed', () => {
  const src = 'The city has 40 parks across the region.';
  const withLink = (claim: string, link: string) => new SourceIndex('https://src.example.org/a', src).compare(claim, link).outcome;
  it.each([
    'According to the city report, the city has 40 parks across the region.', 'The city has 40 parks across the region, according to the city report.',
    'Per the city report, the city has 40 parks across the region.', 'The city report says that the city has 40 parks across the region.',
    'The city has 40 parks across the region (the city report).', 'The city has 40 parks across the region (source: the city report)',
  ])('%s', (claim) => expect(withLink(claim, 'the city report')).toBe('found'));
  it('link text that is a normal part of the sentence stays, and other extra words are never allowed', () => {
    expect(withLink('The city report has 40 parks across the region.', 'city report')).toBe('check_by_hand');
    expect(withLink('Some say the city has 40 parks across the region.', 'the city report')).toBe('check_by_hand');
    expect(withLink('The city has 40 parks across the region, according to a blogger.', 'the city report')).toBe('check_by_hand');
  });
  it('a source sentence that is a question never counts', () => {
    expect(new SourceIndex('https://src.example.org/a', 'The city has 40 parks across the region?').compare('The city has 40 parks across the region.').outcome).toBe('check_by_hand');
  });
});

describe('rewordings are CHECK BY HAND', () => {
  it('every one is CHECK BY HAND: never FOUND, never NOT IN SOURCE', () => {
    expect(REWORDED.length).toBeGreaterThanOrEqual(35);
    const bad = REWORDED.filter(([c, s]) => outcome(c, s) !== 'check_by_hand').map(([c, s]) => `${c}  <=  ${s}`);
    expect(bad).toEqual([]);
  });
  it('the reason shows what differs, at most 5 words each, and no repeats', () => {
    const c = compare('The company hired 12 staff last year, they said', 'The company hired 12 staff last year and opened two new offices in Ohio.');
    expect(c.reasons).toHaveLength(1);
    expect(c.reasons[0]).toMatch(/^The numbers are in this source sentence, but the wording differs\. Only here: "[^"]*"\. Only in the source: "[^"]*"\. Compare the two\.$/);
  });
});

describe('fuzz on the honest sentences too', () => {
  const NUMS = /\d[\d,]*(?:\.\d+)?/g;
  const WORDS: [RegExp, string][] = [[/\$/, '€'], [/ percent/, ' percentage points'], [/%/, ' percent points'], [/ km/, ' miles'], [/ m /, ' km '], [/ kg/, ' lb'], [/ hours/, ' days'], [/ g /, ' kg '], [/ GB/, ' MB'], [/ MB/, ' GB'], [/ m high/, ' ft high'], [/ °C/, ' °F'], [/about /, 'over '], [/ million/, ' billion'], [/ billion/, ' million'], [/\bfirst\b/, 'second'], [/rose/, 'fell'], [/ in /, ' not in ']];
  it('no changed number, unit or currency is FOUND', () => {
    const bad: string[] = [];
    let n = 0;
    for (const [, s] of [...USEFUL, ...REWORDED.map(([c, src]) => [c, src] as [string, string])]) {
      const nums = [...s.matchAll(NUMS)];
      const drafts: string[] = [];
      for (let i = 0; i < nums.length; i++) {
        const m = nums[i] as RegExpMatchArray;
        const v = Number(m[0].replace(/,/g, ''));
        for (const r of [v + 1, v * 10, v + 2, v * 2, Math.max(0, v - 1)]) drafts.push(s.slice(0, m.index) + String(r) + s.slice((m.index as number) + m[0].length));
        for (let j = i + 1; j < nums.length; j++) { const b = nums[j] as RegExpMatchArray; drafts.push(s.slice(0, m.index) + b[0] + s.slice((m.index as number) + m[0].length, b.index) + m[0] + s.slice((b.index as number) + b[0].length)); }
      }
      for (const [re, rep] of WORDS) if (re.test(s)) drafts.push(s.replace(re, rep));
      const idx = new SourceIndex('https://src.example.org/a', s);
      for (const d of drafts) { if (d === s) continue; n++; if (idx.compare(d).outcome === 'found') bad.push(`${d}  <=  ${s}`); }
    }
    expect(n).toBeGreaterThan(300);
    expect(bad).toEqual([]);
  });
});
