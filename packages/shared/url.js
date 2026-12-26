import { createHash } from 'node:crypto';

export const sha = s => createHash('sha256').update(String(s)).digest('hex');

const TRACKING_PARAM = /^(utm_|fbclid$|gclid$|dclid$|msclkid$|yclid$|igshid$|mc_cid$|mc_eid$|_ga$|ref_)/i;

// Validate and normalize a URL. Returns null for anything NexWeb will not crawl.
export function normalize(raw, base) {
  try {
    const u = new URL(raw, base);
    if (!['http:', 'https:'].includes(u.protocol)) return null;
    if (u.username || u.password || u.port) return null;
    u.hash = '';
    u.hostname = u.hostname.toLowerCase();
    for (const k of [...u.searchParams.keys()]) {
      if (TRACKING_PARAM.test(k)) u.searchParams.delete(k);
    }
    u.searchParams.sort();
    if (u.pathname.length > 1 && u.pathname.endsWith('/')) u.pathname = u.pathname.replace(/\/+$/, '') || '/';
    return u.href.length <= 2000 ? u.href : null;
  } catch {
    return null;
  }
}

// Turn a user supplied site address into a bare hostname.
export function toDomain(input) {
  const raw = String(input || '').trim();
  if (!raw || raw.length > 2048) return null;
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : 'https://' + raw);
    if (!['http:', 'https:'].includes(u.protocol) || u.username || u.password || u.port) return null;
    const host = u.hostname.toLowerCase().replace(/\.$/, '');
    if (!host || host.length > 253) return null;
    if (host.startsWith('.') || host.includes('..')) return null;
    if (!/^[a-z0-9.-]+$/.test(host) && !host.includes(':')) return null;
    return host;
  } catch {
    return null;
  }
}

export function tldOf(domain) {
  const parts = String(domain || '').split('.');
  return parts.length > 1 ? '.' + parts[parts.length - 1] : '';
}

export function isSameHost(a, b) {
  try {
    return new URL(a).hostname === new URL(b).hostname;
  } catch {
    return false;
  }
}
