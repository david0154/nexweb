import dns from 'node:dns';
import net from 'node:net';
import ipaddr from 'ipaddr.js';
import { Agent, fetch } from 'undici';
import { normalize } from './url.js';

export const UA = process.env.CRAWLER_UA || 'NexWebBot/0.1 (+https://nexuzy.in)';
export const FETCH_TIMEOUT_MS = +(process.env.FETCH_TIMEOUT_MS || 10_000);
export const MAX_REDIRECTS = 5;

// ipaddr range 'unicast' covers global IPv4/IPv6 only. Loopback, private,
// link-local (cloud metadata), CGNAT, reserved and multicast all fail.
export const isPublic = ip => {
  try {
    return ipaddr.process(ip).range() === 'unicast';
  } catch {
    return false;
  }
};

export async function isPublicHostname(host) {
  const clean = String(host || '').replace(/^\[|\]$/g, '');
  if (!clean) return false;
  if (net.isIP(clean)) return isPublic(clean);
  try {
    const list = await dns.promises.lookup(clean, { all: true });
    return list.length > 0 && list.every(a => isPublic(a.address));
  } catch {
    return false;
  }
}

// Checks the address actually connected to, which also blocks DNS rebinding.
const dispatcher = new Agent({
  connect: {
    lookup(host, opts, cb) {
      dns.lookup(host, { all: true }, (err, list) => {
        if (err) return cb(err);
        if (!list.length || !list.every(a => isPublic(a.address))) return cb(new Error('Blocked address'));
        opts.all ? cb(null, list) : cb(null, list[0].address, list[0].family);
      });
    },
  },
});

// Fetch a public URL with SSRF protection, manual redirect checks, timeout and a size cap.
export async function safeFetch(url, maxBytes = +(process.env.MAX_PAGE_BYTES || 2_000_000), { headers = {}, timeoutMs = FETCH_TIMEOUT_MS } = {}) {
  const signal = AbortSignal.timeout(timeoutMs);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const host = new URL(url).hostname.replace(/^\[|\]$/g, '');
    if (net.isIP(host) && !isPublic(host)) throw new Error('Blocked address');
    const res = await fetch(url, {
      dispatcher,
      redirect: 'manual',
      signal,
      headers: { 'user-agent': UA, 'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.5', ...headers },
    });
    if (res.status >= 300 && res.status < 400 && res.headers.get('location')) {
      await res.body?.cancel().catch(() => {});
      url = normalize(res.headers.get('location'), url);
      if (!url) throw new Error('Unsafe redirect');
      if (hop === MAX_REDIRECTS) break;
      continue;
    }
    const chunks = [];
    let size = 0;
    for await (const c of res.body ?? []) {
      size += c.length;
      if (size > maxBytes) throw new Error('Page too large');
      chunks.push(c);
    }
    return {
      url,
      status: res.status,
      type: (res.headers.get('content-type') || '').toLowerCase(),
      lastModified: res.headers.get('last-modified'),
      body: Buffer.concat(chunks).toString('utf8'),
    };
  }
  throw new Error('Too many redirects');
}
