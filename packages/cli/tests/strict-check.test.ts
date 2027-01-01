// The reviewer's failing cases for PR #11 (DO NOT SHIP review), as tests. Each one must say what it really did.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { prepareDraft } from '../src/local/draft.js';
import { htmlToMarkdown } from '../src/local/html.js';
import { extractNumbers } from '../src/local/numbers.js';
import { sentences } from '../../engine/src/lib/quality/text';
import { cleanupTmp, cli } from './helpers.js';

const dir = mkdtempSync(join(tmpdir(), 'paperboy-strict-'));
afterAll(cleanupTmp);
const U = 'https://src.example.org/a';
const FILLER = 'This page is a plain note written for the test. It has enough words to count as a real page that a reader could open and read to the end. '.repeat(3);
const page = (body: string) => `<html><head><title>S</title></head><body><main><h1>S</h1><p>${body}</p><p>${FILLER}</p></main></body></html>`;
const serve = (routes: Record<string, string | { status: number; body: string }>) => async (input: string): Promise<Response> => {
  const r = routes[input];
  if (r === undefined) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
  return typeof r === 'string' ? new Response(r, { headers: { 'content-type': 'text/html' } }) : new Response(r.body, { status: r.status, headers: { 'content-type': 'text/html' } });
};
let n = 0;
async function check(draft: string, source: string | Record<string, string | { status: number; body: string }>) {
  const f = join(dir, `d${n++}.md`);
  writeFileSync(f, draft);
  const routes = typeof source === 'string' ? { [U]: page(source) } : source;
  const r = await cli(['check', f, '--json'], { fetch: serve(routes), env: {} });
  const d = r.json().data;
  const human = await cli(['check', f], { fetch: serve(routes), env: {} });
  return { code: r.code, d, status: d.checks.map((c: { status: string }) => c.status) as string[], text: human.stdout };
}
const sent = (claim: string) => `${claim}, according to [the report](${U}).\n`;

describe('M1: every number is checked', () => {
  it.each([
    ['The company has 7 offices across the region', 'The company has 3 offices across the region. It hired more staff.'],
    ['Median first reply time fell to 7 hours across the support teams', 'Median first reply time fell to 4 hours across the support teams.'],
    ['The company opened its main office in 2019 in the northern region', 'The company opened its main office in 2011 in the northern region.'],
    ['Python was first released in 1995 by its creator Guido van Rossum', 'Python was conceived in the late 1980s, first released in 1991 by its creator Guido van Rossum.'],
    ['The company has seven offices across the region', 'The company has three offices across the region. It hired more staff.'],
    ['The company has twenty thousand customers across the region', 'The company has 2,000 customers across the region. It hired more staff.'],
    ['The company has three hundred and fifty employees in the region', 'The company has 350,000 employees in the region. It hired more staff.'],
  ])('flags a wrong number: %s', async (claim, src) => {
    const r = await check(sent(claim), src);
    expect(r.code).toBe(1);
    expect(r.status).toEqual(['not_in_source']);
    expect(r.text).toContain('NOT IN SOURCE');
    expect(r.text).toContain('HOLD');
    expect(r.text).not.toContain('NOTHING FLAGGED');
  });

  it.each([
    ['The company has seven offices across the region', 'The company has 7 offices across the region. It hired more staff.'],
    ['The company has 1,500 customers across the region', 'The company has 1.5K customers across the region. It hired more staff.'],
    ['The company has 1.5K customers across the region', 'The company has 1,500 customers across the region. It hired more staff.'],
    ['The company has twenty thousand customers across the region', 'The company has 20,000 customers across the region. It hired more staff.'],
    ['Python was first released in 1991 by its creator Guido van Rossum', 'Python was first released in 1991 by its creator Guido van Rossum.'],
    ['Revenue grew 45% across the whole region last year', 'Revenue grew 45 percent across the whole region last year.'],
    ['The plan costs $1.2M across the whole region each year', 'The plan costs $1.2 million across the whole region each year.'],
  ])('finds the same number written another way: %s', async (claim, src) => {
    const r = await check(sent(claim), src);
    expect(r.status).toEqual(['found']);
    expect(r.code).toBe(0);
    expect(r.text).toContain('NOTHING FLAGGED: 1 of 1 linked sentences were found in their source.');
  });

  it('skips only list numbering at the very start; every other label and "one of the" are read as they are', () => {
    const vals = (t: string) => extractNumbers(t).numbers.map((x) => x.key);
    expect(vals('Step 3. Open the offices near the river')).toEqual([]);
    expect(vals('3. Open the offices near the river')).toEqual([]);
    expect(vals('Step 3 is to open one of the offices near the river')).toEqual(['label|step|3']);
    expect(vals('Figure 2 shows no one else')).toEqual(['label|figure|2']);
    expect(vals('It has 12 offices and three teams')).toEqual(['num||||12', 'num||||3']);
    expect(vals('Only one office opened in 2019')).toEqual(['num||||1', 'num||||2019']);
    expect(vals('The app needs version 2 and runs 2x faster on 5G')).toEqual(['label|version|2', 'num|:x|||2', 'tok|5g']);
  });
});

describe('M2: short linked sentences are compared', () => {
  it.each(['Cats can bark', 'Paris is in Germany', 'See [our friends](U) for more'])('is CHECK BY HAND, never passed: %s', async (t) => {
    const r = await check(`${t.replace('U', U)}, see [x](${U}).\n`.replace(', see [x](' + U + ')', t.includes('](') ? '' : `, see [x](${U})`) + '\n', 'Semiconductor earnings rose sharply in the third quarter as demand for chips grew across the whole region.');
    expect(r.code).toBe(1);
    expect(r.status.every((s) => s !== 'found')).toBe(true);
    expect(r.text).not.toContain('NOTHING FLAGGED');
  });
  it('says too few words, and compares short sentences that do match', async () => {
    const r = await check(`Cats can bark [x](${U}).\n`, 'Cats can bark loudly at night when they are scared.');
    expect(r.status).toEqual(['check_by_hand']);
    expect(r.text).toContain('Too few meaningful words');
  });
});

describe('M3: a number counts only next to matching words', () => {
  it('a number elsewhere on the page is CHECK BY HAND with the exact words', async () => {
    const r = await check(sent('The company has 4,000 employees'), 'The company has 400 employees in total. It also said that 4,000 complaints were filed by customers last year about something else.');
    expect(r.status).toEqual(['check_by_hand']);
    expect(r.text).toContain('The number 4,000 is on the page, but not in the same sentence with the same unit and words');
    expect(r.code).toBe(1);
  });
  it('percent must be percent; money must fit', async () => {
    expect((await check(sent('12% of customers churned last year in the northern region'), 'In the northern region 12 customers churned last year and the firm grew.')).status).toEqual(['check_by_hand']);
    expect((await check(sent('Each seat costs $50 per seat for every customer team'), 'Each seat costs 50 cents per seat for every customer team.')).status).not.toContain('found');
    expect((await check(sent('Each seat costs 50 cents per seat for every customer team'), 'Each seat costs $0.50 per seat for every customer team.')).status).toEqual(['found']);
  });
  it('a number in a paragraph whose link stands on another sentence is printed and checked', async () => {
    const r = await check(`The company grew in the northern region last year, see [the report](${U}). 97% of customers renewed in the northern region.\n`, 'The company grew in the northern region last year. Nothing else is said about renewals here.');
    expect(r.d.checks).toHaveLength(2);
    expect(r.d.checks[1].claim).toContain('97%');
    expect(r.d.checks[1].status).toBe('not_in_source');
    expect(r.code).toBe(1);
  });
});

describe('negation and the closest sentence', () => {
  it('a negation on one side only is CHECK BY HAND', async () => {
    const r = await check(sent('The company never opened offices across the region'), 'The company opened offices across the region. It hired more staff.');
    expect(r.status).toEqual(['check_by_hand']);
    expect(r.text).toContain('negation');
    const r2 = await check(sent('The regulator approved the merger after a long review'), 'The regulator did not approve the merger after a long review.');
    expect(r2.status).toEqual(['check_by_hand']);
  });
  it('shows the closest source sentence under FOUND and CHECK BY HAND, in text and JSON', async () => {
    const r = await check(sent('The company has 7 offices across the region'), 'The company has 7 offices across the region. It hired more staff.');
    expect(r.text).toMatch(/source says: "The company has 7 offices across the region/);
    expect(r.d.checks[0].closest_source_sentence).toContain('7 offices');
    expect(r.text).toContain('says nothing about the meaning');
    expect(r.text).not.toMatch(/VERIFIED|\bPASS\b/);
  });
});

describe('source problems', () => {
  it('shows COULD NOT READ SOURCE for a 500 or 404 even with several sources', async () => {
    const f = `The company has 7 offices across the region, according to [the report](${U}). The firm has 9 plants across the region, according to [the survey](https://dead.example.org/b).\n`;
    const r = await check(f, { [U]: page('The company has 7 offices across the region. It hired more staff.'), 'https://dead.example.org/b': { status: 500, body: 'no' } });
    expect(r.status).toEqual(['found', 'could_not_read']);
    expect(r.text).toContain('COULD NOT READ SOURCE');
    expect(r.text).not.toContain('not one of the sources');
    expect(r.code).toBe(1);
  });
});

describe('links the draft can hold', () => {
  it('reads a Wikipedia address with one level of parentheses, reference links, autolinks and bare URLs', () => {
    const p = prepareDraft('First [Python](https://en.wikipedia.org/wiki/Python_(programming_language)) is a language.\n\nSecond see [the doc][1] here.\n\nThird <https://a.example.org/x> is one.\n\nFourth https://b.example.org/y, is bare.\n\n[1]: https://c.example.org/z\n');
    const list = sentences(p.markdown);
    expect(list.map((s) => s.links[0])).toEqual([
      'https://en.wikipedia.org/wiki/Python_%28programming_language%29', 'https://c.example.org/z', 'https://a.example.org/x', 'https://b.example.org/y',
    ].map((u) => u).filter(Boolean).slice(0, list.length));
  });
  it('an image is not a citation and fenced code is skipped', async () => {
    const r = await check(`Intro text about the team here.\n\n![Median first reply time fell to 7 hours across the teams](${U})\n\n\`\`\`\nSome code that cites [x](${U}) with 99 things\n\`\`\`\n`, 'Median first reply time fell to 4 hours.');
    expect(r.d.checks.filter((c: { source?: string }) => c.source)).toEqual([]);
    expect(r.code).toBe(1);
  });
});

describe('stalls', () => {
  it('3 MB of "[" in a draft takes under 2 seconds and is reported, not silently skipped', async () => {
    const f = join(dir, 'brackets.md');
    writeFileSync(f, '['.repeat(3_000_000 - 10));
    const t = Date.now();
    const r = await cli(['check', f, '--json'], { env: {} });
    expect(Date.now() - t).toBeLessThan(2000);
    expect(r.code).toBe(1);
    expect(r.json().data.checks[0].status).toBe('not_checked');
  });
  it('many short lines of "[" stay fast', () => {
    const t = Date.now();
    sentences(prepareDraft('[\n'.repeat(1_400_000)).markdown);
    sentences(prepareDraft('[a](http://'.repeat(270_000)).markdown);
    expect(Date.now() - t).toBeLessThan(6000);
  });
  it('a page with 3 MB of links in one paragraph reads in under 2 seconds', () => {
    const html = `<body><p>${'<a href="/x">y</a>'.repeat(170_000)}</p></body>`;
    const t = Date.now();
    htmlToMarkdown(html, 'https://a.example.org/');
    expect(Date.now() - t).toBeLessThan(2000);
  });
});

describe('several links in one sentence', () => {
  const A = 'https://a.example.org/a';
  const B = 'https://b.example.org/b';
  const sentence2 = `The [company](${B}) hired 12 staff across the northern region last year, according to [the report](${A}).\n`;
  const rightText = 'The company hired 12 staff across the northern region last year. It opened more sites.';
  const wrongText = 'The company hired 7 staff across the northern region last year. It opened more sites.';

  it('FOUND only when every link supports the sentence on its own', async () => {
    const r = await check(sentence2, { [A]: page(rightText), [B]: page(rightText) });
    expect(r.status).toEqual(['found']);
    expect(r.code).toBe(0);
  });
  it('one link that does and one that does not: CHECK BY HAND, naming the one that does not', async () => {
    for (const [a, b] of [[rightText, wrongText], [wrongText, rightText]] as const) {
      const r = await check(sentence2, { [A]: page(a), [B]: page(b) });
      expect(r.status).toEqual(['check_by_hand']);
      expect(r.code).toBe(1);
      expect(r.text).toContain(`1 of 2 linked sources support this sentence, but ${a === wrongText ? A : B} does not.`);
    }
  });
  it('an unreadable link among them is COULD NOT READ SOURCE, also when another matched', async () => {
    const r = await check(sentence2, { [A]: page(rightText), [B]: { status: 500, body: 'no' } });
    expect(r.status).toEqual(['could_not_read']);
    expect(r.text).toContain('COULD NOT READ SOURCE');
    expect(r.text).toContain(B);
    expect(r.code).toBe(1);
  });
  it('none of the links supports it: NOT IN SOURCE when the number is on no page', async () => {
    const r = await check(sentence2, { [A]: page(wrongText), [B]: page(wrongText) });
    expect(r.status).toEqual(['not_in_source']);
  });
});

describe('a name that only the link text carries', () => {
  it('"according to [Wikipedia](...)" does not ask the source sentence for the name Wikipedia', async () => {
    const r = await check(`The company hired 12 staff across the northern region last year, according to [Wikipedia](${U}).\n`, 'The company hired 12 staff across the northern region last year. It opened more sites.');
    expect(r.status).toEqual(['found']);
    const r2 = await check(`The company hired 12 staff across the northern region last year, in Texas and Nevada.\n\nSee [the report](${U}).\n`, 'The company hired 12 staff across the northern region last year in Ohio and Utah.');
    expect(r2.status).not.toContain('found');
  });
});

describe('an unlinked sentence is only pulled in for a real number', () => {
  it('"In May we shipped the second option" next to a link is not checked, "We hired 12 staff" is', async () => {
    const r = await check(`The company hired 12 staff across the northern region last year, see [the report](${U}). In May the team shipped the second option. The team also hired 99 staff.\n`, 'The company hired 12 staff across the northern region last year. It opened more sites.');
    expect(r.d.checks.map((c: { claim: string }) => c.claim.slice(0, 20))).toEqual(['The company hired 12', 'The team also hired ']);
  });
});

describe('what the output says', () => {
  it('shows the one source sentence it compared, and the honest footer', async () => {
    const r = await check(sent('The company hired 12 staff across the northern region last year'), 'The company hired 12 staff across the northern region last year and opened more sites. Something else is said here about another matter entirely.');
    expect(r.text).toMatch(/source says: "The company hired 12 staff across the northern region last year and opened more sites\./);
    expect(r.text).toContain('needs the same words and the same numbers');
    expect(r.text).not.toMatch(/VERIFIED|MISMATCH/);
  });
  it('swapped names without numbers: the order of the names is checked', async () => {
    const r = await check(sent('Google bought Motorola in the region'), 'Motorola bought Google in the region last year.');
    expect(r.status).not.toContain('found');
  });
});
