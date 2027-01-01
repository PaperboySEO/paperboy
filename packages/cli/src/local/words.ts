// Content words of a sentence, lightly stemmed, for comparing a sentence with a source.

export const STOP = new Set(
  ('the and for are but you your with that this from have has had was were will can may its their they them our out all any one two more most than then also into over about when what where while which who how why per each other such only just been being does did doing very ' +
    'there these those would could should some many much after before during between said says according report reports link also however because since like make made makes use used uses').split(' '),
);
export const stem = (w: string): string => {
  const x = w.replace(/^'+|'+$/g, '').replace(/ies$/, 'y').replace(/(?<=[^s])s$/, '');
  return x.length > 5 ? x.slice(0, 5) : x;
};
export const NEG_WORD = /^(?:not|never|none|nobody|nothing|neither|nor|cannot|without)$|n['’]t$/;
export function contentWords(s: string): string[] {
  return [...new Set((s.toLowerCase().match(/[a-z][a-z'’-]*/g) ?? []).filter((w) => w.length > 3 && !STOP.has(w) && !NEG_WORD.test(w)).map(stem))];
}

/** A word that can stand next to a number as "the thing it counts": long enough, not a function word, not a negation. */
export const isAnchor = (w: string): boolean => w.length > 3 && !STOP.has(w) && !NEG_WORD.test(w);

// Words that say which way something went. A sentence that says one way against a source that says the other is CHECK BY HAND.
const UP = 'rose rise rises rising risen grew grow grows growing growth increase increased increases increasing up higher more gain gained gains gaining climb climbed climbs surge surged jump jumped improve improved improves expand expanded larger greater highest largest most raised raise raises gained above exceed exceeded open opened opens opening launched start started starts began begin bought buy buys acquired hired hire hires win won wins joined admitted approved approve approves accept accepted passed'.split(' ');
const DOWN = 'fell fall falls falling fallen drop dropped drops dropping decrease decreased decreases decreasing decline declined declines shrank shrink shrinks shrunk down lower less fewer loss lost lose loses losing reduce reduced reduces reducing cut cuts plunge plunged slump slumped smaller lowest smallest least below worse worsened close closed closes closing shut ended end ends stopped stop stops finished sold sell sells left fired fire fires dismissed rejected reject rejects refused declined failed fail fails'.split(' ');
const UPS = new Set(UP);
const DOWNS = new Set(DOWN);

/** The direction words of a sentence: which of the two families it uses. */
export function directions(text: string): { up: string[]; down: string[] } {
  const up: string[] = [];
  const down: string[] = [];
  for (const w of text.toLowerCase().match(/[a-z]+/g) ?? []) {
    if (UPS.has(w) && !DOWNS.has(w)) up.push(w);
    else if (DOWNS.has(w) && !UPS.has(w)) down.push(w);
  }
  return { up, down };
}

/** Capitalised words that are not the first word: names. Used only to see two names in a different order. */
const OPENERS = new Set(('today overall currently however meanwhile recently later earlier still already now then also first second third last next many several some most more less early late since during until after before between through about around nearly almost roughly exactly only just january february march april may june july august september october november december monday tuesday wednesday thursday friday saturday sunday').split(' '));
export function names(text: string): string[] {
  const out: string[] = [];
  const re = /[A-Z][A-Za-z]{2,}/g;
  for (const m of text.matchAll(re)) {
    const w = m[0].toLowerCase();
    if (STOP.has(w) || OPENERS.has(w)) continue;
    out.push(w);
  }
  return out;
}
