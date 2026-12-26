// Crawler trap detection. Identifies URLs that lead to infinite loops,
// calendar pages, session IDs and other crawler traps.

const CALENDAR_PATTERNS = [
  /\/\d{4}\/\d{1,2}\/\d{1,2}\//,  // /2024/01/01/
  /\/calendar\//i,
  /\/events\/\d{4}/i,
  /[?&]date=\d{4}/i,
  /[?&]month=\d{1,2}/i,
  /[?&]year=\d{4}/i,
];

const SESSION_PATTERNS = [
  /jsessionid/i,
  /phpsessid/i,
  /aspsessionid/i,
  /sid=[a-f0-9]{20,}/i,
  /sessionid=/i,
];

const PAGINATION_PATTERNS = [
  /[?&]page=\d{4,}/i,  // page=1000+
  /[?&]offset=\d{5,}/i,  // offset=10000+
  /[?&]start=\d{5,}/i,
];

const INFINITE_PATTERNS = [
  /\/\.\.\//,  // /../
  /\/\.\//,    // /./
  /\/\/+/,
];

export function isCrawlerTrap(url) {
  if (!url || typeof url !== 'string') return { trap: false };
  try {
    const u = new URL(url);
    const path = u.pathname;
    const search = u.search;
    const full = url;

    // Check calendar traps
    for (const p of CALENDAR_PATTERNS) {
      if (p.test(full)) return { trap: true, reason: 'calendar' };
    }

    // Check session IDs
    for (const p of SESSION_PATTERNS) {
      if (p.test(full)) return { trap: true, reason: 'session_id' };
    }

    // Check infinite pagination
    for (const p of PAGINATION_PATTERNS) {
      if (p.test(full)) return { trap: true, reason: 'deep_pagination' };
    }

    // Check infinite path patterns
    for (const p of INFINITE_PATTERNS) {
      if (p.test(path)) return { trap: true, reason: 'infinite_path' };
    }

    // Check URL length
    if (url.length > 2000) return { trap: true, reason: 'too_long' };

    // Check too many query parameters
    if (u.searchParams.size > 10) return { trap: true, reason: 'too_many_params' };

    // Check path depth (too deep)
    const segments = path.split('/').filter(Boolean);
    if (segments.length > 15) return { trap: true, reason: 'deep_path' };

    return { trap: false };
  } catch {
    return { trap: true, reason: 'invalid_url' };
  }
}

export function isBlockedPath(path) {
  const blocked = [
    '/wp-admin/', '/wp-login.php', '/admin/', '/login', '/logout',
    '/register', '/signup', '/cart', '/checkout', '/account',
    '/api/', '/ajax/', '/xmlrpc.php',
  ];
  const lower = String(path || '').toLowerCase();
  return blocked.some(b => lower.includes(b));
}
