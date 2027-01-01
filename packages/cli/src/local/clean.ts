/** Control characters, line and paragraph separators and bidirectional overrides: none of these may reach a terminal as is. */
// eslint-disable-next-line no-control-regex
const UNSAFE = /[\u0000-\u001f\u007f-\u009f\u061c\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]/gu;

/** Makes text from a draft or a web page safe to print: unsafe characters become visible \uXXXX escapes. */
export function clean(text: string): string {
  return text.replace(UNSAFE, (ch) => `\\u${ch.charCodeAt(0).toString(16).padStart(4, '0')}`);
}
