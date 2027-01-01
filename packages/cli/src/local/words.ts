// Content words of a sentence, lightly stemmed, for comparing a sentence with a source.

const STOP = new Set(
  ('the and for are but you your with that this from have has had was were will can may its their they them our out all any one two more most than then also into over about when what where while which who how why per each other such only just been being does did doing very ' +
    'there these those would could should some many much after before during between said says according report reports link also however because since like make made makes use used uses').split(' '),
);
export const stem = (w: string): string => {
  const x = w.replace(/^'+|'+$/g, '').replace(/ies$/, 'y').replace(/(?<=[^s])s$/, '');
  return x.length > 5 ? x.slice(0, 5) : x;
};
const NEG_WORD = /^(?:not|never|none|nobody|nothing|neither|nor|cannot|without)$|n['’]t$/;
export function contentWords(s: string): string[] {
  return [...new Set((s.toLowerCase().match(/[a-z][a-z'’-]*/g) ?? []).filter((w) => w.length > 3 && !STOP.has(w) && !NEG_WORD.test(w)).map(stem))];
}
