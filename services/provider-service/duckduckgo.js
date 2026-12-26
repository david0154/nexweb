// DuckDuckGo Instant Answer API only (official JSON endpoint).
// It returns topic answers, not full web results. Nothing is stored in the index.
const strip = s => String(s || '').replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();

export async function duckduckgo(q) {
  const timeout = +(process.env.DDG_TIMEOUT_MS || 3000);
  const url = 'https://api.duckduckgo.com/?' + new URLSearchParams({
    format: 'json', no_html: '1', no_redirect: '1', skip_disambig: '1', t: 'nexweb', q,
  });
  const res = await fetch(url, {
    signal: AbortSignal.timeout(timeout),
    headers: { 'user-agent': 'NexWeb/0.1 (+https://nexuzy.in)' },
  });
  if (!res.ok) throw new Error('DuckDuckGo HTTP ' + res.status);
  const data = await res.json();
  const out = [];
  if (data.AbstractURL && data.AbstractText) {
    out.push({ url: data.AbstractURL, title: strip(data.AbstractText).slice(0, 120), description: strip(data.AbstractText) });
  }
  const walk = list => {
    for (const t of list || []) {
      if (t.FirstURL && t.Text) out.push({ url: t.FirstURL, title: strip(t.Text).slice(0, 120), description: strip(t.Text) });
      else if (Array.isArray(t.Topics)) walk(t.Topics);
      if (out.length >= 10) return;
    }
  };
  walk(data.RelatedTopics);
  if (out.length < 10) walk(data.Results);
  return out;
}
