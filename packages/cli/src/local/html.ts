// A small, forgiving HTML reader. It turns a page into Markdown that keeps links as [text](https://absolute-url), which
// is the shape the engine's sentence splitter reads, and into plain text for the pages a draft cites. No dependencies.

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '\u2013', mdash: '\u2014', hellip: '\u2026',
  lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', copy: '\u00a9', reg: '\u00ae', trade: '\u2122',
  euro: '\u20ac', pound: '\u00a3', yen: '\u00a5', cent: '\u00a2', times: '\u00d7', middot: '\u00b7', bull: '\u2022',
  deg: '\u00b0', plusmn: '\u00b1', frac12: '\u00bd', laquo: '\u00ab', raquo: '\u00bb', shy: '',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]*);/gi, (m, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      return Number.isInteger(code) && code > 0 && code <= 0x10ffff && !(code >= 0xd800 && code <= 0xdfff) ? String.fromCodePoint(code) : ' ';
    }
    return NAMED[body.toLowerCase()] ?? m;
  });
}

const DROP_BLOCKS = ['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'nav', 'footer', 'header', 'form', 'aside', 'button', 'select', 'head', 'textarea'];
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'ul', 'ol', 'table', 'thead', 'tbody', 'blockquote', 'pre', 'figure', 'figcaption', 'dl', 'dt', 'dd', 'br', 'hr', 'body', 'html', 'details', 'summary']);

/** hidden, aria-hidden="true", style display:none or visibility:hidden: not text a reader sees. */
function hiddenByAttrs(attrs: string): boolean {
  if (!attrs) return false;
  if (/(?:^|\s)hidden(?=[\s=/]|$)/i.test(attrs)) return true;
  if (/(?:^|\s)aria-hidden\s*=\s*["']?true\b/i.test(attrs)) return true;
  const st = attr(attrs, 'style');
  return st !== undefined && /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/i.test(st);
}

function attr(attrs: string, name: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(attrs);
  const v = m?.[1] ?? m?.[2] ?? m?.[3];
  return v === undefined ? undefined : decodeEntities(v);
}

function slice(html: string, tag: string): string | undefined {
  const open = new RegExp(`<${tag}\\b[^>]*>`, 'i').exec(html);
  if (!open) return undefined;
  const from = open.index + open[0].length;
  const close = html.toLowerCase().lastIndexOf(`</${tag}`);
  return html.slice(from, close > from ? close : undefined);
}

export function pageTitle(html: string): string {
  const og = /<meta\b[^>]*property\s*=\s*["']og:title["'][^>]*>/i.exec(html);
  const t = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const h1 = /<h1\b[^>]*>([\s\S]*?)<\/h1>/i.exec(html);
  const fromOg = og ? attr(og[0], 'content') : undefined;
  const raw = t?.[1] ?? fromOg ?? h1?.[1] ?? '';
  return decodeEntities(raw.replace(/<[^>]*>/g, '')).replace(/\s+/g, ' ').trim();
}

export function absoluteHttp(href: string, base: string): string | undefined {
  try {
    const u = new URL(href.trim(), base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return undefined;
    u.hash = '';
    const full = u.toString();
    const cut = full.indexOf('/', full.indexOf('//') + 2);
    const tail = cut < 0 ? '' : full.slice(cut);
    return (cut < 0 ? full : full.slice(0, cut)) + tail.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/\[/g, '%5B').replace(/\]/g, '%5D').replace(/\s/g, '%20');
  } catch {
    return undefined;
  }
}

const DROP_MAIN = new Set(DROP_BLOCKS);
const DROP_WHOLE = new Set(['script', 'style', 'noscript', 'svg', 'template', 'head', 'textarea']);
const VOID = new Set(['br', 'hr', 'img', 'input', 'meta', 'link', 'source', 'wbr', 'area', 'base', 'col', 'embed', 'param', 'track']);

/** The main content of a page as Markdown. Prefers <article>, then <main>, then <body>. One linear pass, so a hostile page cannot stall it. */
export function htmlToMarkdown(html: string, baseUrl: string, opts: { whole?: boolean } = {}): string {
  const body = opts.whole ? html : (slice(html, 'article') ?? slice(html, 'main') ?? slice(html, 'body') ?? html);
  const drop = opts.whole ? DROP_WHOLE : DROP_MAIN;

  const blocks: string[] = [];
  let buf = '';
  let prefix = '';
  // The text before an open link is parked here, so closing a link never copies the whole buffer (many links stay linear).
  let inLink = false;
  let preLink = '';
  let linkHref: string | undefined;
  let inRow = false;
  let skipName = '';
  let skipDepth = 0;
  const flush = (): void => {
    if (inLink) {
      buf = preLink + buf;
      inLink = false;
    }
    const text = buf.replace(/\s+/g, ' ').trim();
    if (text.length >= 2 || (text && prefix.startsWith('#'))) blocks.push(`${prefix}${text}`);
    buf = '';
    prefix = '';
  };
  // Square brackets in page text would read as link syntax to the sentence splitter, so they become round ones.
  const addText = (t: string): void => {
    buf += decodeEntities(t).replace(/\[(?:note\s)?\d{1,3}\]/g, '').replace(/\[/g, '(').replace(/\]/g, ')');
  };

  let i = 0;
  while (i < body.length) {
    const lt = body.indexOf('<', i);
    if (lt < 0) {
      if (!skipName) addText(body.slice(i));
      break;
    }
    if (lt > i && !skipName) addText(body.slice(i, lt));
    const next = body[lt + 1] ?? '';
    if (body.startsWith('<!--', lt)) {
      const end = body.indexOf('-->', lt + 4);
      if (end < 0) break;
      i = end + 3;
      continue;
    }
    if (!/[A-Za-z/]/.test(next)) {
      if (!skipName) buf += '<';
      i = lt + 1;
      continue;
    }
    const gt = body.indexOf('>', lt + 1);
    if (gt < 0) break;
    const tagText = body.slice(lt + 1, gt);
    i = gt + 1;
    const m = /^(\/?)([A-Za-z][A-Za-z0-9:-]*)/.exec(tagText);
    if (!m) continue;
    const closing = m[1] === '/';
    const name = (m[2] ?? '').toLowerCase();
    const attrs = tagText.slice(m[0].length);

    if (skipName) {
      if (name === skipName && !VOID.has(name) && !tagText.endsWith('/')) {
        skipDepth += closing ? -1 : 1;
        if (skipDepth <= 0) skipName = '';
      }
      continue;
    }
    if ((drop.has(name) || hiddenByAttrs(attrs)) && !closing && !VOID.has(name) && !tagText.endsWith('/')) {
      skipName = name;
      skipDepth = 1;
      buf += ' ';
      continue;
    }
    if (name === 'a') {
      if (!closing) {
        if (inLink) buf = preLink + buf; // an unclosed link before this one stays plain text
        preLink = buf;
        buf = '';
        inLink = true;
        linkHref = attr(attrs, 'href');
      } else if (inLink) {
        const text = buf.replace(/\s+/g, ' ').trim();
        const href = linkHref ? absoluteHttp(linkHref, baseUrl) : undefined;
        buf = preLink + (href && text ? `[${text}](${href})` : text);
        preLink = '';
        inLink = false;
      }
      continue;
    }
    if (/^h[1-6]$/.test(name)) {
      flush();
      if (!closing) prefix = `${'#'.repeat(Number(name[1]))} `;
      continue;
    }
    if (name === 'li') {
      flush();
      if (!closing) prefix = '- ';
      continue;
    }
    if (name === 'tr') {
      flush();
      inRow = !closing;
      if (!closing) prefix = '| ';
      continue;
    }
    if (name === 'td' || name === 'th') {
      if (closing && inRow) buf += ' | ';
      continue;
    }
    if (BLOCK.has(name)) flush();
  }
  flush();
  return blocks.join('\n\n');
}

/** Markdown without its link syntax: what a reader sees. */
export function markdownToText(md: string): string {
  return md.replace(/\[([^\[\]]*)\]\(https?:\/\/(?:\[[0-9a-fA-F:.]{2,45}\]|(?=[^()\s\[\]]))(?:[^()\s\[\]]|\([^()\s\[\]]*\))*\)/g, '$1');
}

export function htmlToText(html: string, baseUrl: string): string {
  return markdownToText(htmlToMarkdown(html, baseUrl));
}

/** Everything a reader could see on the page, minus scripts and styles. Used when the main content is thin. */
export function wholePageText(html: string, baseUrl: string): string {
  return markdownToText(htmlToMarkdown(html, baseUrl, { whole: true }));
}
