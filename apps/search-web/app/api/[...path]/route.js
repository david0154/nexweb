import { NextResponse } from 'next/server';

const API = process.env.API_URL || 'http://localhost:4000';

// Same-origin proxy to the NexWeb API. Forwards cookies, CSRF header and API key
// so the browser never needs cross-origin access to the internal API.
async function handler(req, { params }) {
  const { path } = await params;
  const target = `${API}/api/${path.map(encodeURIComponent).join('/')}${new URL(req.url).search}`;
  const headers = new Headers();
  for (const name of ['cookie', 'x-csrf-token', 'content-type', 'x-api-key', 'x-forwarded-for']) {
    const value = req.headers.get(name);
    if (value) headers.set(name, value);
  }
  let body;
  if (!['GET', 'HEAD'].includes(req.method)) body = Buffer.from(await req.arrayBuffer());
  let res;
  try {
    res = await fetch(target, { method: req.method, headers, body, cache: 'no-store', redirect: 'manual' });
  } catch {
    return NextResponse.json({ error: 'NexWeb API is unavailable', code: 'API_UNAVAILABLE' }, { status: 502 });
  }
  const out = new Headers();
  const type = res.headers.get('content-type');
  if (type) out.set('content-type', type);
  const cookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  for (const cookie of cookies) out.append('set-cookie', cookie);
  return new NextResponse(await res.arrayBuffer(), { status: res.status, headers: out });
}

export { handler as GET, handler as POST, handler as PATCH, handler as DELETE, handler as PUT };
