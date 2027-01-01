// Fetching pages for the keyless check, with the guard rails a tool that reads arbitrary links needs:
// http and https only, no login in the address, no private or loopback address (checked on the literal address, after
// DNS, at connect time and again after every redirect), at most 5 redirects, a 3 MB size limit and a 15 second limit.
import { lookup as dnsLookup } from 'node:dns';
import { lookup as dnsPromises } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import { isIP } from 'node:net';
import { brotliDecompressSync, gunzipSync, inflateSync } from 'node:zlib';
import { VERSION } from '../version.js';
import { isPrivateAddress } from './ip.js';

export const MAX_BYTES = 3 * 1024 * 1024;
export const TIMEOUT_MS = 15_000;
export const MAX_REDIRECTS = 5;
export const USER_AGENT = `paperboy-cli/${VERSION} (+https://paperboyseo.com)`;

/** A fetch that did not happen for a reason worth showing to the user, in plain words. */
export class FetchProblem extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'FetchProblem';
  }
}

export interface RawResponse {
  status: number;
  headers: { get(name: string): string | null };
  body: AsyncIterable<Uint8Array>;
  close?: () => void;
}

export type Transport = (url: URL, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<RawResponse>;

export interface FetchPolicy {
  /** Performs one request without following redirects. Default: node http and https with a guarded DNS lookup. */
  transport?: Transport;
  /** Resolves a host name to addresses. Default: the system resolver. Tests inject one. */
  resolve?: (host: string) => Promise<string[]>;
  maxBytes?: number;
  timeoutMs?: number;
}

export interface Fetched {
  finalUrl: string;
  contentType: string;
  text: string;
}

const LOCAL_NAMES = /(^|\.)(localhost|local|internal|localdomain|lan|home|corp|intranet)$/i;

async function systemResolve(host: string): Promise<string[]> {
  return (await dnsPromises(host, { all: true, verbatim: true })).map((a) => a.address);
}

/** Throws FetchProblem unless the address is a public http or https web address. */
export async function assertPublic(url: URL, resolve: FetchPolicy['resolve']): Promise<void> {
  if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new FetchProblem('refused: only http and https addresses are read');
  if (url.username || url.password) throw new FetchProblem('refused: the address has a login inside it');
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host) throw new FetchProblem('refused: the address has no host');
  const refused = new FetchProblem('refused: the address points to a private or local network');
  if (isIP(host)) {
    if (isPrivateAddress(host)) throw refused;
    return;
  }
  if (LOCAL_NAMES.test(host)) throw refused;
  if (!resolve) return;
  let addrs: string[];
  try {
    addrs = await resolve(host);
  } catch {
    throw new FetchProblem('could not find that host name');
  }
  if (addrs.length === 0) throw new FetchProblem('could not find that host name');
  if (addrs.some(isPrivateAddress)) throw refused;
}

type LookupCb = (err: Error | null, address: string | { address: string; family: number }[], family?: number) => void;

/** Connect-time DNS lookup that fails when any answer is a private address, so a name cannot change its mind between check and use. */
function guardedLookup(hostname: string, options: { all?: boolean; family?: number }, cb: LookupCb): void {
  dnsLookup(hostname, { all: true, verbatim: true, ...(options.family ? { family: options.family } : {}) }, (err, addrs) => {
    if (err) return cb(err, '');
    if (addrs.length === 0 || addrs.some((a) => isPrivateAddress(a.address))) return cb(new FetchProblem('refused: the address points to a private or local network'), '');
    if (options.all) return cb(null, addrs);
    const first = addrs[0];
    return first ? cb(null, first.address, first.family) : cb(new FetchProblem('could not find that host name'), '');
  });
}

export const nodeTransport: Transport = (url, init) =>
  new Promise((resolve, reject) => {
    const mod = url.protocol === 'https:' ? https : http;
    const req = mod.request(url, { method: 'GET', headers: init.headers, signal: init.signal, agent: false, lookup: guardedLookup as never }, (res) => {
      resolve({
        status: res.statusCode ?? 0,
        headers: { get: (name) => { const v = res.headers[name.toLowerCase()]; return Array.isArray(v) ? v.join(', ') : (v ?? null); } },
        body: res,
        close: () => res.destroy(),
      });
    });
    req.on('error', reject);
    req.end();
  });

/** Adapts a fetch function (tests, or a caller with its own fetch) to a Transport. Redirects are left to safeGet. */
export function fetchTransport(f: (input: string, init?: RequestInit) => Promise<Response>): Transport {
  return async (url, init) => {
    const res = await f(url.toString(), { method: 'GET', headers: init.headers, redirect: 'manual', signal: init.signal });
    return {
      status: res.status,
      headers: res.headers,
      body: (res.body ?? (async function* () { /* empty */ })()) as AsyncIterable<Uint8Array>,
      close: () => void res.body?.cancel().catch(() => undefined),
    };
  };
}

function describeError(err: unknown): string {
  if (err instanceof FetchProblem) return err.message;
  const cause = err instanceof Error && err.cause instanceof FetchProblem ? err.cause : undefined;
  if (cause) return cause.message;
  const name = err instanceof Error ? err.name : '';
  if (name === 'TimeoutError' || name === 'AbortError') return 'timed out after 15 s';
  const codeOf = (e: unknown): string => (e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : '');
  const code = codeOf(err) || codeOf(err instanceof Error ? err.cause : undefined);
  if (code === 'ENOTFOUND' || code === 'EAI_AGAIN') return 'could not find that host name';
  if (code) return `could not connect (${code})`;
  return 'could not connect';
}

function decode(bytes: Buffer, contentType: string): string {
  const label = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType)?.[1];
  try {
    return new TextDecoder(label ?? 'utf-8').decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

const TEXTUAL = /^(text\/|application\/(xhtml\+xml|xml|json)|$)/i;

export async function safeGet(rawUrl: string, policy: FetchPolicy = {}): Promise<Fetched> {
  const maxBytes = policy.maxBytes ?? MAX_BYTES;
  const transport = policy.transport ?? nodeTransport;
  const signal = AbortSignal.timeout(policy.timeoutMs ?? TIMEOUT_MS);
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    throw new FetchProblem('not a valid web address');
  }
  try {
    for (let hop = 0; ; hop++) {
      await assertPublic(url, policy.resolve);
      const res = await transport(url, {
        signal,
        headers: { 'User-Agent': USER_AGENT, Accept: 'text/html,application/xhtml+xml,text/plain,text/markdown;q=0.9,*/*;q=0.1', 'Accept-Encoding': 'gzip, deflate, br' },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
        res.close?.();
        if (hop >= MAX_REDIRECTS) throw new FetchProblem('too many redirects');
        try {
          url = new URL(res.headers.get('location') as string, url);
        } catch {
          throw new FetchProblem('redirected to an invalid address');
        }
        continue;
      }
      if (res.status < 200 || res.status >= 300) {
        res.close?.();
        throw new FetchProblem(`HTTP ${res.status}`);
      }
      const contentType = (res.headers.get('content-type') ?? '').split(';')[0]?.trim().toLowerCase() ?? '';
      if (!TEXTUAL.test(contentType)) {
        res.close?.();
        throw new FetchProblem(`not a web page (${contentType})`);
      }
      const declared = Number(res.headers.get('content-length') ?? '0');
      if (declared > maxBytes) {
        res.close?.();
        throw new FetchProblem(`larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
      }
      const chunks: Buffer[] = [];
      let total = 0;
      for await (const chunk of res.body) {
        total += chunk.byteLength;
        if (total > maxBytes) {
          res.close?.();
          throw new FetchProblem(`larger than ${Math.round(maxBytes / 1024 / 1024)} MB`);
        }
        chunks.push(Buffer.from(chunk));
      }
      let bytes = Buffer.concat(chunks);
      const encoding = (res.headers.get('content-encoding') ?? '').trim().toLowerCase();
      try {
        if (encoding === 'gzip' || encoding === 'x-gzip') bytes = gunzipSync(bytes, { maxOutputLength: maxBytes });
        else if (encoding === 'deflate') bytes = inflateSync(bytes, { maxOutputLength: maxBytes });
        else if (encoding === 'br') bytes = brotliDecompressSync(bytes, { maxOutputLength: maxBytes });
      } catch {
        throw new FetchProblem(`larger than ${Math.round(maxBytes / 1024 / 1024)} MB once unpacked, or damaged`);
      }
      return { finalUrl: url.toString(), contentType, text: decode(bytes, res.headers.get('content-type') ?? '') };
    }
  } catch (err) {
    throw err instanceof FetchProblem ? err : new FetchProblem(describeError(err));
  }
}
