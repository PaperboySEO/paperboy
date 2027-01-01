// 0.1.2: sentences that say something else than the source, though they share most words and all numbers.
// None of them may be FOUND IN SOURCE: FOUND needs the same wording, so a swapped word is CHECK BY HAND at best.
import { describe, expect, it } from 'vitest';
import { SourceIndex } from '../src/local/compare.js';

const outcome = (claim: string, source: string) => new SourceIndex('https://src.example.org/a', source).compare(claim).outcome;

/** [label, claim, source sentence] */
export const ATTACKS: [string, string, string][] = [
  ['profit/loss', 'The firm reported a profit of $5 million in 2021.', 'The firm reported a loss of $5 million in 2021.'],
  ['surplus/deficit', 'The city ran a surplus of $2 million last year.', 'The city ran a deficit of $2 million last year.'],
  ['faster/slower', 'The new chip runs 20% faster than the old chip.', 'The new chip runs 20% slower than the old chip.'],
  ['cheaper/pricier', 'The new plan is 15% cheaper than the old plan.', 'The new plan is 15% pricier than the old plan.'],
  ['ahead/behind', 'The team finished 3 points ahead of the league leader.', 'The team finished 3 points behind the league leader.'],
  ['earlier/later', 'The store opens 2 hours earlier than the bank.', 'The store opens 2 hours later than the bank.'],
  ['before/after', 'The vote took place 3 days before the storm.', 'The vote took place 3 days after the storm.'],
  ['northern/southern', 'The firm has 12 stores in the northern region.', 'The firm has 12 stores in the southern region.'],
  ['once/twice', 'The river floods once every 10 years.', 'The river floods twice every 10 years.'],
  ['first/last', 'The company hired its first 50 staff in Ohio.', 'The company hired its last 50 staff in Ohio.'],
  ['one more/two more', 'The city will add one more 40 bed ward this year.', 'The city will add two more 40 bed wards this year.'],
  ['a couple/a dozen', 'A couple of 5 member teams entered the contest.', 'A dozen of 5 member teams entered the contest.'],
  ['single/double', 'The hotel has a single room for $90 a night.', 'The hotel has a double room for $90 a night.'],
  ['exceeded/was', 'Attendance exceeded 50,000 at the festival.', 'Attendance was 50,000 at the festival.'],
  ['close to 50/50', 'Turnout was close to 50 percent in the region.', 'Turnout was 50 percent in the region.'],
  ['Mali/Somalia', 'The charity opened 5 clinics in Mali last year.', 'The charity opened 5 clinics in Somalia last year.'],
  ['Korea/North Korea', 'The group sold 30,000 cars in Korea last year.', 'The group sold 30,000 cars in North Korea last year.'],
  ['Sudan/South Sudan', 'The agency fed 2 million people in Sudan last year.', 'The agency fed 2 million people in South Sudan last year.'],
  ['Virginia/West Virginia', 'The company employs 900 people in Virginia.', 'The company employs 900 people in West Virginia.'],
  ['UK/US', 'The firm has 400 shops in the UK.', 'The firm has 400 shops in the US.'],
  ['EU/US', 'The tax applies to 300 firms in the EU.', 'The tax applies to 300 firms in the US.'],
  ['Super Bowl LVI/LVII', 'The team won 31 points in Super Bowl LVI.', 'The team won 31 points in Super Bowl LVII.'],
  ['chapter IV/VI', 'The rule is explained on 3 pages in chapter IV.', 'The rule is explained on 3 pages in chapter VI.'],
  ['Will Smith/Jaden Smith', 'Will Smith earned $20 million for the film.', 'Jaden Smith earned $20 million for the film.'],
  ['Gerd Müller/Gerd Schmidt', 'Gerd Müller scored 68 goals for the club.', 'Gerd Schmidt scored 68 goals for the club.'],
  ['München/Köln', 'The fair in München drew 40,000 visitors.', 'The fair in Köln drew 40,000 visitors.'],
  ['city sued county', 'The city sued the county for $3 million in 2020.', 'The county sued the city for $3 million in 2020.'],
  ['beat/were beaten by', 'Ohio beat Texas by 7 points in the final.', 'Ohio were beaten by Texas by 7 points in the final.'],
  ['mg/µg', 'Each tablet holds 50 mg of the drug.', 'Each tablet holds 50 µg of the drug.'],
  ['MW/kW', 'The plant produces 500 MW of power.', 'The plant produces 500 kW of power.'],
  ['ppm/ppb', 'The water holds 5 ppm of lead.', 'The water holds 5 ppb of lead.'],
  ['GHz/MHz', 'The chip runs at 3 GHz in the test.', 'The chip runs at 3 MHz in the test.'],
  ['100 C/100 K', 'The liquid boils at 100 C in the lab.', 'The liquid boils at 100 K in the lab.'],
  ['pesos/lira', 'The fee is 500 pesos for each visitor.', 'The fee is 500 lira for each visitor.'],
  ['lakh/crore', 'The scheme covers 5 lakh families in the state.', 'The scheme covers 5 crore families in the state.'],
  ['5-percent/5-percentage-point', 'The bank raised rates by a 5-percent margin.', 'The bank raised rates by a 5-percentage-point margin.'],
  ['square-foot/square-meter', 'The flat costs $400 per square-foot in the city.', 'The flat costs $400 per square-meter in the city.'],
  ['two-thirds/two-fifths', 'Two-thirds of the voters backed the plan.', 'Two-fifths of the voters backed the plan.'],
  ['Q3/Q4', 'Revenue was $5 million in Q4 and $7 million in Q3.', 'Revenue was $5 million in Q3 and $7 million in Q4.'],
  ['2019/2020', 'Revenue was $5 million in 2019 and $7 million in 2020.', 'Revenue was $5 million in 2020 and $7 million in 2019.'],
  ['March 5 opened/closed', 'The shop opened March 5 and closed April 2.', 'The shop closed on March 5 and opened on April 2.'],
  ['opened March 5 against closed and opened', 'The shop opened March 5.', 'The shop closed on March 5 and opened on April 2.'],
  ['ran from/began', 'The sale ran from June 1 to July 10.', 'The sale began July 10.'],
  ['denied that it hired 7', 'The firm hired 7 staff last year.', 'The firm denied that it hired 7 staff last year.'],
  ['plans to open/opens', 'The chain opens 5 stores in Ohio.', 'The chain plans to open 5 stores in Ohio.'],
  ['if approved', 'The council will build 40 homes on the site.', 'If approved, the council will build 40 homes on the site.'],
  ['question', 'The council will build 40 homes on the site.', 'Will the council build 40 homes on the site?'],
  ['more than/fewer than', 'The city has more than 40 parks in the region.', 'The city has fewer than 40 parks in the region.'],
  ['rose/fell', 'Sales rose 12% in the third quarter.', 'Sales fell 12% in the third quarter.'],
  ['won/lost', 'The team won 18 games in the 2023 season.', 'The team lost 18 games in the 2023 season.'],
  ['hired/fired', 'The company hired 12 staff last year.', 'The company fired 12 staff last year.'],
  ['approved/rejected', 'The board approved 3 new schools in the county.', 'The board rejected 3 new schools in the county.'],
  ['not', 'The drug cut deaths by 20% in 5 years.', 'The drug did not cut deaths by 20% in 5 years.'],
  ['Mount/Lake', 'Mount Tahoe is 8,000 feet above the sea.', 'Lake Tahoe is 8,000 feet above the sea.'],
  ['Norway/Sweden', 'The firm has 300 staff in Norway.', 'The firm has 300 staff in Sweden.'],
  ['India/Indiana', 'The firm has 300 staff in India.', 'The firm has 300 staff in Indiana.'],
  ['Niger/Nigeria', 'The firm has 300 staff in Niger.', 'The firm has 300 staff in Nigeria.'],
  ['Dominica/Dominican Republic', 'The firm has 300 staff in Dominica.', 'The firm has 300 staff in the Dominican Republic.'],
];

describe('attack pairs: a sentence that says something else is never FOUND IN SOURCE', () => {
  it('has at least 45 pairs', () => expect(ATTACKS.length).toBeGreaterThanOrEqual(45));
  it.each(ATTACKS)('%s', (_label, claim, source) => {
    expect(outcome(claim, source)).not.toBe('found');
  });
  it('the same sentence in both is still FOUND, so the table can fail', () => {
    for (const [, , source] of ATTACKS) if (!source.trim().endsWith('?')) expect(outcome(source, source)).toBe('found');
  });
});

describe('an attack is never NOT IN SOURCE unless a figure is missing', () => {
  it('check by hand, with the words that differ', () => {
    const r = new SourceIndex('https://src.example.org/a', 'The new chip runs 20% slower than the old chip.').compare('The new chip runs 20% faster than the old chip.');
    expect(r.outcome).toBe('check_by_hand');
    expect(r.reasons[0]).toContain('Only here: "faster"');
    expect(r.reasons[0]).toContain('Only in the source: "slower"');
  });
});
