// Review of 0.1.2: wrong FOUND found by an independent reviewer. None of these may be FOUND IN SOURCE.
import { describe, expect, it } from 'vitest';
import { SourceIndex } from '../src/local/compare.js';
import { htmlToText } from '../src/local/html.js';

const out = (claim: string, source: string) => new SourceIndex('https://src.example.org/a', source).compare(claim).outcome;
const PAIRS: [string, string, string][] = [
  ['few', 'Few people came to the 5 events in the city.', 'A few people came to the 5 events in the city.'],
  ['little', 'A little rain fell on the 5 hills in the city.', 'Little rain fell on the 5 hills in the city.'],
  ['a level', 'Students with A level maths earn 5 percent more.', 'Students with level maths earn 5 percent more.'],
  ['a before figure', 'The firm made the 5 percent profit in the year.', 'The firm made a 5 percent profit in the year.'],
  ['US/us', 'The fund gave 50 grants to US firms in the year.', 'The fund gave 50 grants to us firms in the year.'],
  ['us/US', 'The fund gave 50 grants to us firms in the year.', 'The fund gave 50 grants to US firms in the year.'],
  ['WHO/who', 'The WHO said 5 cases were found in the city.', 'The who said 5 cases were found in the city.'],
  ['+5', 'Output changed by +5 percent in the quarter.', 'Output changed by 5 percent in the quarter.'],
  ['5 against +5', 'Output changed by 5 percent in the quarter.', 'Output changed by +5 percent in the quarter.'],
  ['5m', 'The tower stands 5m tall in the city.', 'The tower stands 5 million tall in the city.'],
  ['Article 5(2)', 'Article 5 requires members to pay 5 percent of the budget.', 'Article 5(2) requires members to pay 5 percent of the budget.'],
  ['737(800)', 'Boeing 737 seats 160 people in the cabin.', 'Boeing 737(800) seats 160 people in the cabin.'],
  ['f(2)', 'The function f returns 4 when it is called.', 'The function f(2) returns 4 when it is called.'],
  ['Dr.', 'Smith reported 5 million cases in the year.', 'Dr. Smith reported 5 million cases in the year.'],
  ['approx.', '5 million in the year fell short of the goal.', 'The firm made approx. 5 million in the year fell short of the goal.'],
  ['Mr.', 'The firm made 5 million in the year said Mr.', 'The firm made 5 million in the year said Mr. Jones of the board.'],
  ['table cells', 'The firm made 5 million in the year.', '| The firm made 5 million | in the year. |'],
];
describe('review 0.1.2 wrong FOUND', () => {
  for (const [label, claim, source] of PAIRS) it(label, () => expect(out(claim, source)).not.toBe('found'));

  it('a source sentence cut at 700 characters is never FOUND', () => {
    const source = 'The firm reported 9 million in sales for the year ' + 'and the board was pleased with it '.repeat(30) + 'but none of this is true and the auditors found a loss.';
    const first = source.slice(0, 700);
    const claim = first.slice(0, first.lastIndexOf(' ')).trim();
    expect(out(claim, source)).not.toBe('found');
  });
});

describe('what still counts as the same', () => {
  const found = (c: string, s: string) => expect(out(c, s)).toBe('found');
  it('exact sentences', () => found('The city will build 40 homes this year.', 'The city will build 40 homes this year.'));
  it('one marker after a full stop', () => found('The city built a 40 bed ward in the year.', 'The city built a 40 bed ward in the year.(41) Then it closed.'));
  it('a few against a few', () => found('A few people came to the 5 events in the city.', 'A few people came to the 5 events in the city.'));
  it('abbreviation kept whole', () => found('Dr. Smith reported 5 million cases in the year.', 'Dr. Smith reported 5 million cases in the year.'));
  it('$5m stays readable', () => found('The firm raised $5m in the year.', 'The firm raised $5m in the year.'));
  it('a sentence after a short one', () => found('The firm made 5 million in the year.', 'Jones said so. The firm made 5 million in the year.'));
});

describe('html', () => {
  const claim = 'Vaccines cause 5 kinds of illness in children.';
  for (const tag of ['<p hidden>', '<p aria-hidden="true">', '<p style="display:none">', '<p style="color:red; visibility: hidden">', '<textarea>', '<template>', '<noscript>']) {
    it(`skips ${tag}`, () => {
      const name = /<(\w+)/.exec(tag)?.[1] ?? 'p';
      const text = htmlToText(`<html><body><main><p>Hello there.</p>${tag}${claim}</${name}><p>Other words here.</p></main></body></html>`, 'https://src.example.org/');
      expect(text).not.toContain('Vaccines');
      expect(text).toContain('Other words');
    });
  }
  it('keeps visible text', () => expect(htmlToText('<main><p style="color:red">Visible words here.</p></main>', 'https://src.example.org/')).toContain('Visible'));
});
