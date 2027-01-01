// Readies a Markdown draft for the sentence splitter: fenced code is skipped, images are plain text (an image is not a
// citation), reference links, autolinks and bare URLs become inline links, and an address with one level of parentheses
// survives. Every regex here is linear on bracket-heavy input. A line over MAX_LINE characters is not read and is reported.

export const MAX_LINE = 5000;

export interface PreparedDraft {
  markdown: string;
  /** Lines too long to read safely: the start of each, for the report. */
  skippedLines: { line: number; head: string }[];
  /** Fenced code blocks skipped. */
  codeBlocks: number;
}

const encodeUrl = (u: string): string => u.replace(/\(/g, '%28').replace(/\)/g, '%29');
const INLINE = /\[([^\[\]]*)\]\((https?:\/\/(?:\[[0-9a-fA-F:.]{2,45}\]|(?=[^()\s\[\]]))(?:[^()\s\[\]]|\([^()\s\[\]]*\))*)(?:\s+"[^"]*")?\)/g;
const IMAGE = /!\[([^\[\]]*)\]\((?:[^()\s]|\([^()\s]*\))*(?:\s+"[^"]*")?\)/g;
const REF = /\[([^\[\]]*)\]\[([^\[\]]*)\]/g;
const DEF = /^\s{0,3}\[([^\[\]^][^\[\]]{0,200})\]:\s*<?(https?:\/\/[^\s>]+)>?/;
const LINKISH = /\[[^\[\]]*\]\((?:[^()\s]|\([^()\s]*\))*\)|<(https?:\/\/[^\s<>]+)>|https?:\/\/[^\s<>\[\]]+/g;

function trimBare(url: string): { url: string; tail: string } {
  let u = url;
  let tail = '';
  for (;;) {
    const last = u[u.length - 1] ?? '';
    const unbalanced = last === ')' && (u.match(/\(/g)?.length ?? 0) < (u.match(/\)/g)?.length ?? 0);
    if (/[.,;:!?'"*_]/.test(last) || unbalanced) { tail = last + tail; u = u.slice(0, -1); } else break;
  }
  return { url: u, tail };
}

export function prepareDraft(markdown: string): PreparedDraft {
  const lines = markdown.split('\n');
  const skippedLines: { line: number; head: string }[] = [];
  const defs = new Map<string, string>();
  let fence = '';
  let codeBlocks = 0;
  const kept: string[] = [];

  for (let n = 0; n < lines.length; n++) {
    const raw = (lines[n] as string).replace(/\r$/, '');
    const f = /^\s{0,3}(`{3,}|~{3,})/.exec(raw);
    if (fence) {
      if (f && (f[1] as string)[0] === fence[0] && (f[1] as string).length >= fence.length && raw.trim() === f[1]) fence = '';
      kept.push('');
      continue;
    }
    if (f) { fence = f[1] as string; codeBlocks++; kept.push(''); continue; }
    if (raw.length > MAX_LINE) {
      skippedLines.push({ line: n + 1, head: raw.slice(0, 120) });
      kept.push('');
      continue;
    }
    const d = DEF.exec(raw);
    if (d) { defs.set((d[1] as string).trim().toLowerCase(), d[2] as string); kept.push(''); continue; }
    kept.push(raw);
  }

  const out = kept.map((line) => {
    if (!line) return line;
    let s = line.replace(IMAGE, '$1');
    s = s.replace(INLINE, (_m, text: string, url: string) => `[${text}](${encodeUrl(url)})`);
    if (defs.size) {
      s = s.replace(REF, (m, text: string, label: string) => {
        const url = defs.get((label.trim() || text).toLowerCase());
        return url ? `[${text}](${encodeUrl(url)})` : m;
      });
    }
    s = s.replace(LINKISH, (m, auto: string | undefined) => {
      if (m.startsWith('[')) return m;
      if (auto) return `[link](${encodeUrl(auto)})`;
      const { url, tail } = trimBare(m);
      return url.length > 8 ? `[link](${encodeUrl(url)})${tail}` : m;
    });
    return s;
  });
  return { markdown: out.join('\n'), skippedLines, codeBlocks };
}
