import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { run } from '../src/main.js';
import { clean } from '../src/local/clean.js';
import { htmlToMarkdown } from '../src/local/html.js';
import { isPrivateAddress } from '../src/local/ip.js';
import { MAX_BYTES, safeGet, fetchTransport } from '../src/local/safe-fetch.js';
import { cleanupTmp, cli } from './helpers.js';

const dir = mkdtempSync(join(tmpdir(), 'paperboy-local-'));
afterAll(cleanupTmp);

function draft(name: string, text: string): string {
  const p = join(dir, name);
  writeFileSync(p, text);
  return p;
}

const FILLER = 'This page is a plain note written for the test. It has enough words to count as a real page that a reader could open and read to the end. '.repeat(3);
const page = (body: string, title = 'Source') => `<html><head><title>${title}</title></head><body><main><h1>${title}</h1><p>${body}</p><p>${FILLER}</p></main></body></html>`;

type Route = string | { status?: number; location?: string; type?: string; body?: string | Uint8Array; headers?: Record<string, string> };

/** A fetch that serves a fixed map of pages and records every request. */
function site(routes: Record<string, Route>) {
  const calls: { url: string; headers: Record<string, string> }[] = [];
  const fetch = async (input: string, init?: RequestInit): Promise<Response> => {
    calls.push({ url: input, headers: (init?.headers ?? {}) as Record<string, string> });
    const r = routes[input];
    if (r === undefined) throw Object.assign(new TypeError('fetch failed'), { cause: { code: 'ECONNREFUSED' } });
    const route = typeof r === 'string' ? { body: r } : r;
    const headers: Record<string, string> = { 'content-type': route.type ?? 'text/html; charset=utf-8', ...(route.location ? { location: route.location } : {}), ...route.headers };
    return new Response((route.body ?? '') as string, { status: route.status ?? 200, headers });
  };
  return { fetch, calls };
}

const POST = 'https://reports.example.org/median-reply';
const GOOD = page('The median first reply time fell to 4 hours in 2026 across all the support teams we surveyed for this report.');

describe('local check (no account)', () => {
  it('marks a number that is in the linked source as VERIFIED and exits 0', async () => {
    const s = site({ [POST]: GOOD });
    const f = draft('ok.md', `# Reply times\n\nMedian first reply time fell to 4 hours in 2026 across the teams surveyed, according to [the report](${POST}).\n`);
    const r = await cli(['check', f], { fetch: s.fetch, env: {} });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('VERIFIED');
    expect(r.stdout).toContain('PASS: 1 of 1 linked sentence verified');
    expect(r.stdout).toContain('no model');
    expect(r.stdout).toContain('https://paperboyseo.com/?utm_source=cli');
    expect(s.calls.map((c) => c.url)).toEqual([POST]);
    expect(s.calls[0]?.headers['User-Agent']).toMatch(/^paperboy-cli\//);
  });

  it('says so once in plain words: the limits note appears exactly once', async () => {
    const s = site({ [POST]: GOOD });
    const f = draft('once.md', `Median first reply time fell to 4 hours in 2026 across the teams surveyed, according to [the report](${POST}).\n`);
    const r = await cli(['check', f], { fetch: s.fetch, env: {} });
    expect(r.stdout.match(/rule check, run on your machine/g)).toHaveLength(1);
    expect(r.stdout).toContain('cannot judge meaning or tone');
  });

  it('marks a number that is not in the linked source as MISMATCH and exits 1', async () => {
    const s = site({ [POST]: GOOD });
    const f = draft('wrong.md', `Median first reply time fell to 47 hours in 2026 across the teams surveyed, according to [the report](${POST}).\n`);
    const r = await cli(['check', f], { fetch: s.fetch, env: {} });
    expect(r.code).toBe(1);
    expect(r.stdout).toContain('MISMATCH');
    expect(r.stdout).toContain('47 does not appear in the linked source');
    expect(r.stdout).toContain('HOLD: 0 of 1 linked sentence verified');
    expect(r.stdout).not.toContain('VERIFIED');
    expect(r.stdout.match(/MISMATCH/g)).toHaveLength(1);
  });

  it('never counts a source that cannot be fetched as verified', async () => {
    const s = site({ 'https://gone.example.org/a': { status: 404, body: 'nope' } });
    const f = draft('gone.md', '# Note\n\nThe regulator fined 40 firms in 2026, says [the register](https://gone.example.org/a).\n');
    const r = await cli(['check', f], { fetch: s.fetch, env: {} });
    expect(r.code).toBe(1);
    expect(r.stdout).toContain('COULD NOT READ SOURCE');
    expect(r.stdout).toContain('HTTP 404');
    expect(r.stdout).not.toContain('VERIFIED');
    expect(r.stdout).toContain('HOLD');
  });

  it('treats a network failure, a timeout-like error and a non-page as unreadable', async () => {
    const s = site({ 'https://pdf.example.org/x': { type: 'application/pdf', body: 'pdf' } });
    const f = draft('mixed.md', 'Fines reached 40 firms in 2026, says [one](https://pdf.example.org/x). Fees were 75 dollars, says [two](https://offline.example.org/y).\n');
    const r = await cli(['check', f, '--json'], { fetch: s.fetch, env: {} });
    const d = r.json().data;
    expect(d.checks.map((c: { status: string }) => c.status)).toEqual(['could_not_read', 'could_not_read']);
    expect(d.sources.map((x: { reason: string }) => x.reason)).toEqual(['not a web page (application/pdf)', 'could not connect (ECONNREFUSED)']);
  });

  it('refuses private and loopback addresses, including by name, and never sends a request', async () => {
    const s = site({});
    const f = draft('private.md', [
      'Rent rose 12 percent last year, says [a](http://127.0.0.1:8080/x).',
      'Fees were 75 dollars, says [b](http://localhost/y).',
      'Tax was 21 percent, says [c](http://169.254.169.254/latest/meta-data).',
      'Wages rose 5 percent, says [d](http://[::1]/z).',
      'Prices rose 8 percent, says [e](http://2130706433/w).',
    ].join(' ') + '\n');
    const r = await cli(['check', f, '--json'], { fetch: s.fetch, env: {} });
    expect(r.code).toBe(1);
    expect(s.calls).toEqual([]);
    const reasons = r.json().data.sources.map((x: { reason: string }) => x.reason);
    expect(reasons).toHaveLength(5);
    for (const reason of reasons) expect(reason).toContain('private or local network');
  });

  it('refuses a name that resolves to a private address, and a redirect that leads to one', async () => {
    const s = site({ 'https://sneaky.example.org/a': { status: 302, location: 'http://10.0.0.5/admin' }, 'https://rebind.example.org/b': GOOD });
    const resolve = async (host: string) => (host === 'rebind.example.org' ? ['10.1.2.3'] : ['93.184.216.34']);
    const f = draft('rebind.md', 'Fees were 75 dollars, says [a](https://sneaky.example.org/a). Fines were 40 firms, says [b](https://rebind.example.org/b).\n');
    const out: string[] = [];
    const code = await run(['check', f, '--json'], { env: { PAPERBOY_CONFIG_DIR: dir }, stdout: { write: (c) => (out.push(c), true) }, stderr: { write: () => true }, fetch: s.fetch, resolve, interactive: false });
    expect(code).toBe(1);
    const sources = JSON.parse(out.join('')).data.sources as { url: string; reason: string }[];
    expect(sources.map((x) => x.reason)).toEqual(['refused: the address points to a private or local network', 'refused: the address points to a private or local network']);
    expect(s.calls.map((c) => c.url)).toEqual(['https://sneaky.example.org/a']); // the redirect target was never requested
  });

  it('exits 1 with a plain message when the draft has no links', async () => {
    const s = site({});
    const f = draft('nolinks.md', '# Plain\n\nWe wrote this without citing anything at all, and it says so.\n');
    const r = await cli(['check', f], { fetch: s.fetch, env: {} });
    expect(r.code).toBe(1);
    expect(r.stdout).toContain('No sentence with a link was found');
    expect(r.stdout).toContain('HOLD: nothing with a link could be checked');
    expect(r.stdout).not.toContain('PASS');
    expect(s.calls).toEqual([]);
  });

  it('prints exactly one JSON object with --json, with the documented fields', async () => {
    const s = site({ [POST]: GOOD });
    const f = draft('json.md', `Median first reply time fell to 4 hours in 2026 across the teams surveyed, according to [the report](${POST}).\n`);
    const r = await cli(['check', f, '--json'], { fetch: s.fetch, env: {} });
    expect(r.code).toBe(0);
    expect(r.stdout.trim().split('\n')).toHaveLength(1);
    expect(r.json()).toMatchObject({
      ok: true,
      command: 'check',
      data: { mode: 'local', model_used: false, verdict: 'PASS', pass: true, claims_total: 1, claims_verified: 1, checks: [{ status: 'verified', source: POST }], sources: [{ url: POST, read: true }] },
    });
    expect(r.json().data.note).toContain('utm_source=cli');
  });

  it('exit codes: 0 pass, 1 hold, 2 for errors (missing file, missing argument, bad scheme), with JSON errors', async () => {
    const missing = await cli(['check', join(dir, 'nope.md'), '--json'], { env: {} });
    expect(missing.code).toBe(2);
    expect(missing.json()).toMatchObject({ ok: false, error: { code: 'file_error' } });
    const none = await cli(['check'], { env: {} });
    expect(none.code).toBe(2);
    const scheme = await cli(['check', 'ftp://example.org/x.md'], { env: {} });
    expect(scheme.code).toBe(2);
    expect(scheme.stderr).toContain('Only http and https');
    const s = site({});
    const dead = await cli(['check', 'https://down.example.org/post'], { fetch: s.fetch, env: {} });
    expect(dead.code).toBe(2);
    expect(dead.stderr).toContain('Could not read https://down.example.org/post');
  });

  it('checks a live page: fetches it, reads the cited sources, and does not treat its own site as a source', async () => {
    const html = `<html><head><title>Blog post</title></head><body><nav><a href="/x">Home</a></nav><article><h1>Blog post</h1><p>Median first reply time fell to 4 hours in 2026 across the teams surveyed, says <a href="${POST}">the report</a>. Read more on <a href="/pricing">our pricing page</a> which lists every plan.</p></article></body></html>`;
    const s = site({ 'https://blog.example.com/post': html, [POST]: GOOD });
    const r = await cli(['check', 'https://blog.example.com/post'], { fetch: s.fetch, env: {} });
    expect(r.code).toBe(0);
    expect(s.calls.map((c) => c.url)).toEqual(['https://blog.example.com/post', POST]);
    expect(r.stdout).toContain('Read 1 of 1 linked source.');
    expect(r.stdout).toContain('PASS: 1 of 1 linked sentence verified');
    expect(r.stdout).not.toContain('pricing');
  });

  it('caps the run at 20 sources and reports the rest as not read', async () => {
    const routes: Record<string, Route> = {};
    const links: string[] = [];
    for (let i = 1; i <= 22; i++) {
      routes[`https://s${i}.example.org/p`] = GOOD;
      links.push(`Median first reply time fell to 4 hours in 2026 across the teams surveyed, says [r${i}](https://s${i}.example.org/p).`);
    }
    const s = site(routes);
    const f = draft('many.md', links.join('\n\n') + '\n');
    const r = await cli(['check', f, '--json'], { fetch: s.fetch, env: {} });
    expect(s.calls).toHaveLength(20);
    const d = r.json().data;
    expect(d.pass).toBe(false);
    expect(d.checks.filter((c: { status: string }) => c.status === 'could_not_read')).toHaveLength(2);
    expect(d.sources.slice(20).every((x: { reason: string }) => x.reason.includes('more than 20 sources'))).toBe(true);
  });

  it('escapes control characters from drafts before printing them', async () => {
    const s = site({ [POST]: GOOD });
    const f = draft('ctl.md', `Median first reply time fell to 4 hours in 2026 \u001bRED\u0007 \u202eevil across the teams, says [the report](${POST}).\n`);
    const r = await cli(['check', f], { fetch: s.fetch, env: {} });
    expect(r.stdout).not.toContain('\u001b');
    expect(r.stdout).not.toContain('\u202e');
    expect(r.stdout).toContain('\\u001bRED\\u0007');
    expect(r.stdout).toContain('\\u202e');
  });

  it('does not call the hosted API when not signed in, and leaves signed-in checks alone', async () => {
    const s = site({ [POST]: GOOD });
    const f = draft('nokey.md', `Median first reply time fell to 4 hours in 2026 across the teams surveyed, according to [the report](${POST}).\n`);
    const r = await cli(['check', f], { fetch: s.fetch, env: { PAPERBOY_API_KEY: undefined } });
    expect(r.stdout).not.toContain('Not signed in');
    expect(s.calls.every((c) => !c.url.includes('/api/v1/'))).toBe(true);
    const signed = site({ 'https://paperboyseo.com/api/v1/fact-check': { type: 'application/json', body: JSON.stringify({ pass: true, claims_total: 1, claims_verified: 1, checks: [{ claim: 'c', status: 'verified' }] }) } });
    const r2 = await cli(['check', f], { fetch: signed.fetch, env: { PAPERBOY_API_KEY: 'pb_live_test_key_000000' } });
    expect(r2.code).toBe(0);
    expect(signed.calls.map((c) => c.url)).toEqual(['https://paperboyseo.com/api/v1/fact-check']);
  });

  it('reads banned claims from --banned', async () => {
    const s = site({ [POST]: GOOD });
    const f = draft('ban.md', `Median first reply time fell to 4 hours in 2026 and it is guaranteed results, says [the report](${POST}).\n`);
    const b = draft('banned.txt', '# never say\nguaranteed results\n');
    const r = await cli(['check', f, '--banned', b, '--json'], { fetch: s.fetch, env: {} });
    expect(r.code).toBe(1);
    expect(r.json().data.checks.map((c: { status: string }) => c.status)).toContain('banned_claim');
  });
});

describe('safe fetching', () => {
  it('enforces the 3 MB limit, with and without a content-length header', async () => {
    const big = new Uint8Array(MAX_BYTES + 10).fill(97);
    const s = site({ 'https://big.example.org/a': { body: big }, 'https://big.example.org/b': { body: big, headers: { 'content-length': String(big.length) } } });
    for (const u of ['https://big.example.org/a', 'https://big.example.org/b']) {
      await expect(safeGet(u, { transport: fetchTransport(s.fetch) })).rejects.toThrow('larger than 3 MB');
    }
  });

  it('stops after 5 redirects and refuses non web schemes and logins in the address', async () => {
    const routes: Record<string, Route> = {};
    for (let i = 0; i < 8; i++) routes[`https://loop.example.org/${i}`] = { status: 301, location: `https://loop.example.org/${i + 1}` };
    const t = fetchTransport(site(routes).fetch);
    await expect(safeGet('https://loop.example.org/0', { transport: t })).rejects.toThrow('too many redirects');
    await expect(safeGet('file:///etc/passwd', { transport: t })).rejects.toThrow('only http and https');
    await expect(safeGet('https://user:pw@example.org/', { transport: t })).rejects.toThrow('login');
  });

  it('times out', async () => {
    const hang = async (_u: string, init?: RequestInit): Promise<Response> => new Promise((_res, rej) => init?.signal?.addEventListener('abort', () => rej(init.signal?.reason)));
    await expect(safeGet('https://slow.example.org/', { transport: fetchTransport(hang), timeoutMs: 30 })).rejects.toThrow('timed out after 15 s');
  });

  it('classifies addresses', () => {
    for (const ip of ['127.0.0.1', '10.2.3.4', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::', '::1', '::ffff:127.0.0.1', '::ffff:10.0.0.1', 'fc00::1', 'fd12::1', 'fe80::1', 'ff02::1', '64:ff9b::7f00:1', '2002:7f00:1::1', '2001:db8::1']) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['93.184.216.34', '8.8.8.8', '172.32.0.1', '172.15.0.1', '2606:4700:4700::1111', '::ffff:8.8.8.8', '2a00:1450:4001::200e']) {
      expect(isPrivateAddress(ip), ip).toBe(false);
    }
  });
});

describe('helpers', () => {
  it('turns a page into markdown that keeps links, drops navigation and decodes entities', () => {
    const md = htmlToMarkdown('<body><nav><a href="/n">Nav</a></nav><main><h2>Fees &amp; costs</h2><p>It costs <a href="/pricing?x=1#top">$5&nbsp;a month</a> now.</p><ul><li>One</li><li>Two</li></ul></main></body>', 'https://a.example.org/post');
    expect(md).toBe('## Fees & costs\n\nIt costs [$5 a month](https://a.example.org/pricing?x=1) now.\n\n- One\n\n- Two');
  });

  it('reads hostile pages in linear time (unclosed tags, comments, quotes and brackets)', () => {
    const started = Date.now();
    for (const piece of ['<nav ', '<!-- ', '<a href="', '<a <a ', '[', '<p>[x]( ']) {
      const md = htmlToMarkdown(`<body><p>start</p>${piece.repeat(150_000)}`, 'https://a.example.org/');
      expect(md.startsWith('start')).toBe(true);
    }
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('escapes control characters, line separators and bidi overrides', () => {
    expect(clean('a\u001b[2Jb\nc\u2028d\u202ee')).toBe('a\\u001b[2Jb\\u000ac\\u2028d\\u202ee');
  });
});
