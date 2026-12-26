'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

function csrfToken() {
  const raw = document.cookie.split('; ').find(c => c.startsWith('nexweb_csrf='))?.split('=')[1] || '';
  try { return decodeURIComponent(raw); } catch { return raw; }
}

async function api(path, opts = {}) {
  const method = opts.method || 'GET';
  const res = await fetch('/api/v1' + path, {
    method,
    headers: {
      ...(opts.body ? { 'content-type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'x-csrf-token': csrfToken() } : {}),
    },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Request failed');
  return data;
}

const fmt = d => (d ? new Date(d).toLocaleString() : '—');

export default function WebmasterClient({ user }) {
  const router = useRouter();
  const [sites, setSites] = useState([]);
  const [siteInput, setSiteInput] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [detail, setDetail] = useState(null);
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);
  const [sitemapUrl, setSitemapUrl] = useState('');
  const [urlList, setUrlList] = useState('');
  const [removalUrl, setRemovalUrl] = useState('');
  const [removalReason, setRemovalReason] = useState('');
  const [perf, setPerf] = useState(null);

  const notify = (type, text) => setMessage({ type, text });

  const loadSites = useCallback(async () => {
    try {
      const data = await api('/webmaster/sites');
      setSites(data.sites || []);
      return data.sites || [];
    } catch (e) {
      notify('bad', e.message);
      return [];
    }
  }, []);

  const loadDetail = useCallback(async id => {
    if (!id) return;
    try {
      const data = await api('/webmaster/sites/' + id);
      setDetail(data);
    } catch (e) {
      notify('bad', e.message);
    }
  }, []);

  useEffect(() => { loadSites(); }, [loadSites]);
  useEffect(() => {
    if (!selectedId) { setDetail(null); return; }
    setPerf(null);
    loadDetail(selectedId);
  }, [selectedId, loadDetail]);

  async function run(fn) {
    setBusy(true);
    setMessage(null);
    try { await fn(); } catch (e) { notify('bad', e.message); } finally { setBusy(false); }
  }

  const addSite = e => {
    e.preventDefault();
    run(async () => {
      const data = await api('/webmaster/sites', { method: 'POST', body: { site: siteInput } });
      setSiteInput('');
      notify('ok', `Added ${data.site.domain}. Verify ownership to start crawling.`);
      await loadSites();
      setSelectedId(data.site.id);
    });
  };

  const verify = method => run(async () => {
    const data = await api(`/webmaster/sites/${selectedId}/verify`, { method: 'POST', body: { method } });
    notify(data.ok ? 'ok' : 'warn', data.ok ? 'Domain verified. A crawl of the homepage was queued.' : data.detail);
    await loadSites();
    await loadDetail(selectedId);
  });

  const submitSitemap = e => {
    e.preventDefault();
    run(async () => {
      await api('/webmaster/sitemaps', { method: 'POST', body: { websiteId: selectedId, url: sitemapUrl } });
      notify('ok', 'Sitemap queued for processing by the crawler.');
      await loadDetail(selectedId);
    });
  };

  const submitUrls = e => {
    e.preventDefault();
    run(async () => {
      const urls = urlList.split('\n').map(s => s.trim()).filter(Boolean);
      const data = await api('/webmaster/urls', { method: 'POST', body: { websiteId: selectedId, urls } });
      setUrlList('');
      notify(data.rejected.length ? 'warn' : 'ok', `Queued ${data.queued} URL(s).` + (data.rejected.length ? ` Rejected ${data.rejected.length}: ${data.rejected.slice(0, 3).map(r => r.reason).join('; ')}` : ''));
      await loadDetail(selectedId);
      await loadSites();
    });
  };

  const requestRemoval = e => {
    e.preventDefault();
    run(async () => {
      await api('/webmaster/removal-requests', { method: 'POST', body: { websiteId: selectedId, url: removalUrl || undefined, reason: removalReason } });
      setRemovalUrl(''); setRemovalReason('');
      notify('ok', 'Removal request sent to the NexWeb team.');
      await loadDetail(selectedId);
    });
  };

  const loadPerf = () => run(async () => {
    setPerf(await api(`/webmaster/performance?websiteId=${selectedId}`));
  });

  const logout = async () => {
    await fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'x-csrf-token': csrfToken() } }).catch(() => {});
    router.push('/login');
    router.refresh();
  };

  const site = detail?.site;
  const stats = detail?.stats;

  return (
    <main>
      <header className="top">
        <a href="/"><img src="/logo.png" alt="NexWeb home" width="160" height="48" /></a>
        <b>Webmaster Portal</b>
        <span className="meta" style={{ marginLeft: 'auto' }}>{user.email}</span>
        <a href="/account">Account</a>
        {user.role === 'admin' && <a href="/admin">Admin</a>}
        <button className="btn ghost small" onClick={logout}>Sign out</button>
      </header>

      {message && <p className={message.type === 'bad' ? 'alert' : 'note'} role="status">{message.text}</p>}

      <div className="card">
        <h3>Register a website</h3>
        <form className="row" onSubmit={addSite}>
          <input type="text" placeholder="example.com or https://example.com" value={siteInput} onChange={e => setSiteInput(e.target.value)} required />
          <button className="btn" disabled={busy}>Add website</button>
        </form>
        <p className="note">You must prove you own the domain before NexWeb accepts sitemaps or URLs. Verification does not force indexing: the crawler still follows robots.txt rules and crawl-delay, and the quality and duplicate checks still apply.</p>
      </div>

      <div className="card wide">
        <h3>Your websites</h3>
        {!sites.length && <p className="note">No websites registered yet.</p>}
        {sites.length > 0 && (
          <table>
            <thead><tr><th>Domain</th><th>Status</th><th>Discovered</th><th>Indexed</th><th>Last crawl</th><th /></tr></thead>
            <tbody>
              {sites.map(s => (
                <tr key={s.id}>
                  <td><a href={`https://${s.domain}`} rel="noopener noreferrer nofollow" target="_blank">{s.domain}</a></td>
                  <td className={s.verified ? 'ok' : 'warn'}>{s.verified ? 'Verified' : 'Pending verification'}</td>
                  <td>{s.stats.discovered}</td>
                  <td>{s.stats.indexed}</td>
                  <td>{fmt(s.stats.lastCrawl)}</td>
                  <td><button className="btn small ghost" onClick={() => setSelectedId(s.id)}>Manage</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {site && detail && (
        <>
          <div className="card wide">
            <h3>{site.domain}</h3>
            <div className="grid">
              <div className="stat"><b>{stats.discovered}</b><span>Discovered URLs</span></div>
              <div className="stat"><b>{stats.indexed}</b><span>Indexed pages</span></div>
              <div className="stat"><b>{stats.duplicates}</b><span>Duplicates</span></div>
              <div className="stat"><b>{stats.blocked}</b><span>Blocked (robots.txt / policy)</span></div>
              <div className="stat"><b>{stats.lastCrawl ? new Date(stats.lastCrawl).toLocaleDateString() : '—'}</b><span>Last crawl</span></div>
              <div className="stat"><b>{detail.robots.allowCrawl ? 'Allowed' : 'Paused'}</b><span>Domain crawl policy</span></div>
            </div>
            <p className="note">Canonical or duplicate URLs consolidated: {stats.duplicates}. Blocked by robots.txt: {stats.byStatus.blocked_robots || 0}. HTTP errors: {Object.entries(stats.byStatus).filter(([k]) => k.startsWith('http_')).reduce((a, [, v]) => a + v, 0)}.</p>
          </div>

          {!site.verified && (
            <div className="card wide">
              <h3>Verify domain ownership</h3>
              <p>Choose one method. Your verification token is <code className="token">{site.verificationToken}</code>.</p>
              <ul>
                <li><b>DNS TXT record:</b> add a TXT record to <code>{site.domain}</code> (or <code>_nexweb-verify.{site.domain}</code>) with value <code>nexweb-verify={site.verificationToken}</code>.</li>
                <li><b>HTML file:</b> create <code>https://{site.domain}/nexweb-verify-{site.verificationToken}.txt</code> containing only the token.</li>
                <li><b>Meta tag:</b> add <code>&lt;meta name=&quot;nexweb-site-verification&quot; content=&quot;{site.verificationToken}&quot;&gt;</code> in the <code>&lt;head&gt;</code> of your homepage.</li>
              </ul>
              <div className="row">
                <button className="btn" disabled={busy} onClick={() => verify('dns')}>Check DNS TXT</button>
                <button className="btn" disabled={busy} onClick={() => verify('file')}>Check HTML file</button>
                <button className="btn" disabled={busy} onClick={() => verify('meta')}>Check meta tag</button>
              </div>
              <p className="note">NexWeb fetches your site with protection against internal network addresses. Plain HTTP is not fetched for verification.</p>
            </div>
          )}

          {site.verified && (
            <>
              <div className="card wide">
                <h3>Submit a sitemap</h3>
                <form className="row" onSubmit={submitSitemap}>
                  <input type="text" placeholder={`https://${site.domain}/sitemap.xml`} value={sitemapUrl} onChange={e => setSitemapUrl(e.target.value)} required />
                  <button className="btn" disabled={busy}>Submit sitemap</button>
                </form>
                <p className="note">Submitted sitemaps go through the same crawl queue, robots.txt rules, crawl-delay and quality checks as discovered pages.</p>
                {detail.sitemaps.length > 0 && (
                  <table>
                    <thead><tr><th>Sitemap</th><th>Status</th><th>URLs</th><th>Submitted</th><th>Fetched</th></tr></thead>
                    <tbody>
                      {detail.sitemaps.map(s => (
                        <tr key={s.id}><td>{s.url}</td><td>{s.status}{s.error ? ' — ' + s.error : ''}</td><td>{s.urlCount}</td><td>{fmt(s.lastSubmittedAt)}</td><td>{fmt(s.lastFetchedAt)}</td></tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              <div className="card wide">
                <h3>Submit URLs for crawling</h3>
                <form onSubmit={submitUrls}>
                  <textarea rows={3} placeholder={`https://${site.domain}/page-1\nhttps://${site.domain}/page-2`} value={urlList} onChange={e => setUrlList(e.target.value)} required />
                  <div className="row"><button className="btn" disabled={busy}>Submit URLs</button><span className="note">Up to 100 URLs per request and {200} per day. URLs must be on your verified domain.</span></div>
                </form>
              </div>
            </>
          )}

          <div className="card wide">
            <h3>Crawl errors</h3>
            {detail.verifications.length > 0 && (
              <p className="note">Last verification checks: {detail.verifications.slice(0, 3).map(v => `${v.method}:${v.status}`).join(', ')}</p>
            )}
            <CrawlErrors websiteId={site.id} />
          </div>

          <div className="card wide">
            <h3>Removal requests</h3>
            <form className="row" onSubmit={requestRemoval}>
              <input type="text" placeholder={`Optional page URL on ${site.domain}`} value={removalUrl} onChange={e => setRemovalUrl(e.target.value)} />
              <input type="text" placeholder="Reason" value={removalReason} onChange={e => setRemovalReason(e.target.value)} required minLength={5} />
              <button className="btn" disabled={busy}>Send request</button>
            </form>
            {detail.removalRequests.length > 0 && (
              <table>
                <thead><tr><th>URL / domain</th><th>Reason</th><th>Status</th><th>Created</th></tr></thead>
                <tbody>
                  {detail.removalRequests.map(r => (
                    <tr key={r.id}><td>{r.url || site.domain}</td><td>{r.reason}</td><td>{r.status}</td><td>{fmt(r.createdAt)}</td></tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card wide">
            <h3>Search performance</h3>
            <button className="btn ghost small" onClick={loadPerf} disabled={busy}>Load last 30 days</button>
            {perf && (
              <>
                <p>Impressions: <b>{perf.impressions}</b></p>
                {perf.topQueries.map(q => <div key={q.query} className="meta">{q.query} — {q.count}</div>)}
                <p className="note">{perf.note}</p>
              </>
            )}
          </div>
        </>
      )}
    </main>
  );
}

function CrawlErrors({ websiteId }) {
  const [errors, setErrors] = useState(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    api(`/webmaster/crawl-errors?websiteId=${websiteId}`)
      .then(d => { if (alive) setErrors(d.errors || []); })
      .catch(e => { if (alive) setErr(e.message); });
    return () => { alive = false; };
  }, [websiteId]);
  if (err) return <p className="alert">{err}</p>;
  if (!errors) return <p className="note">Loading...</p>;
  if (!errors.length) return <p className="note">No crawl errors recorded.</p>;
  return (
    <table>
      <thead><tr><th>URL</th><th>Status</th><th>HTTP</th><th>Error</th><th>When</th></tr></thead>
      <tbody>
        {errors.slice(0, 50).map(e => (
          <tr key={e.url + e.status}><td>{e.url}</td><td>{e.status}</td><td>{e.httpStatus ?? '—'}</td><td>{e.lastError || '—'}</td><td>{e.crawledAt ? new Date(e.crawledAt).toLocaleString() : '—'}</td></tr>
        ))}
      </tbody>
    </table>
  );
}
