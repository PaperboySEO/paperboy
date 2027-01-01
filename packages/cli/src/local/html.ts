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

const DROP_BLOCKS = ['script', 'style', 'noscript', 'svg', 'template', 'iframe', 'nav', 'footer', 'header', 'form', 'aside', 'button', 'select', 'head'];
const BLOCK = new Set(['p', 'div', 'section', 'article', 'main', 'ul', 'ol', 'table', 'thead', 'tbody', 'blockquote', 'pre', 'figure', 'figcaption', 'dl', 'dt', 'dd', 'br', 'hr', 'body', 'html', 'details', 'summary']);
const TAG = /<(\/?)([a-zA-Z][a-zA-Z0-9:-]*)((?:"[^"]*"|'[^']*'|[^>"'])*)>|([^<]+|<)/g;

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
    return u.toString().replace(/\)/g, '%29').replace(/\s/g, '%20');
  } catch {
    return undefined;
  }
}

/** The main content of a page as Markdown. Prefers <article>, then <main>, then <body>. */
export function htmlToMarkdown(html: string, baseUrl: string, opts: { whole?: boolean } = {}): string {
  let body = html.replace(/<!--[\s\S]*?-->/g, ' ');
  if (!opts.whole) body = slice(body, 'article') ?? slice(body, 'main') ?? slice(body, 'body') ?? body;
  const drop = opts.whole ? ['script', 'style', 'noscript', 'svg', 'template', 'head'] : DROP_BLOCKS;
  for (const tag of drop) body = body.replace(new RegExp(`<${tag}\\b[^>]*>[\\s\\S]*?</${tag}\\s*>`, 'gi'), ' ');

  const blocks: string[] = [];
  let buf = '';
  let prefix = '';
  let linkStart = -1;
  let linkHref: string | undefined;
  let inRow = false;
  const flush = (): void => {
    const text = buf.replace(/\s+/g, ' ').trim();
    if (text.length >= 2 || (text && prefix.startsWith('#'))) blocks.push(`${prefix}${text}`);
    buf = '';
    prefix = '';
    linkStart = -1;
  };

  for (const m of body.matchAll(TAG)) {
    if (m[4] !== undefined) {
      buf += decodeEntities(m[4]);
      continue;
    }
    const closing = m[1] === '/';
    const name = (m[2] ?? '').toLowerCase();
    const attrs = m[3] ?? '';
    if (name === 'a') {
      if (!closing) {
        linkStart = buf.length;
        linkHref = attr(attrs, 'href');
      } else if (linkStart >= 0) {
        const text = buf.slice(linkStart).replace(/\s+/g, ' ').trim().replace(/[[\]]/g, '');
        const href = linkHref ? absoluteHttp(linkHref, baseUrl) : undefined;
        buf = buf.slice(0, linkStart) + (href && text ? `[${text}](${href})` : text);
        linkStart = -1;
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
  return md.replace(/\[([^\]]*)\]\(https?:\/\/[^)\s]+\)/g, '$1');
}

export function htmlToText(html: string, baseUrl: string): string {
  return markdownToText(htmlToMarkdown(html, baseUrl));
}

/** Everything a reader could see on the page, minus scripts and styles. Used when the main content is thin. */
export function wholePageText(html: string, baseUrl: string): string {
  return markdownToText(htmlToMarkdown(html, baseUrl, { whole: true }));
}
