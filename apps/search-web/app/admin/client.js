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
const cls = s => (s === 'ok' || s === 'green' ? 'ok' : s === 'down' || s === 'red' ? 'bad' : 'warn');

export default function AdminClient({ user }) {
  const router = useRouter();
  const [dash, setDash] = useState(null);
  const [health, setHealth] = useState(null);
  const [providers, setProviders] = useState([]);
  const [settings, setSettings] = useState([]);
  const [blocked, setBlocked] = useState([]);
  const [spam, setSpam] = useState(null);
  const [removals, setRemovals] = useState([]);
  const [users, setUsers] = useState([]);
  const [audit, setAudit] = useState([]);
  const [failed, setFailed] = useState([]);
  const [indexes, setIndexes] = useState([]);
  const [analytics, setAnalytics] = useState(null);
  const [encryption, setEncryption] = useState(null);
  const [newEmail, setNewEmail] = useState('');
  const [newName, setNewName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newRole, setNewRole] = useState('webmaster');
  const [message, setMessage] = useState(null);
  const [blockInput, setBlockInput] = useState('');
  const [blockReason, setBlockReason] = useState('');
  const [settingKey, setSettingKey] = useState('crawler_enabled');
  const [settingValue, setSettingValue] = useState('true');
  const [busy, setBusy] = useState(false);

  const notify = (type, text) => setMessage({ type, text });

  const refresh = useCallback(async () => {
    const results = await Promise.allSettled([
      api('/admin/dashboard'), api('/admin/system-health'), api('/admin/providers'), api('/admin/settings'),
      api('/admin/blocked-domains'), api('/admin/spam-reports'), api('/admin/removal-requests'), api('/admin/users'),
      api('/admin/audit-logs?limit=50'), api('/crawler/queue?status=failed'), api('/admin/indexes'), api('/admin/analytics'),
    ]);
    const val = (i, fallback) => (results[i].status === 'fulfilled' ? results[i].value : fallback);
    setDash(val(0, null));
    setHealth(val(1, null));
    setProviders(val(2, { providers: [] }).providers);
    setSettings(val(3, { settings: [] }).settings);
    setBlocked(val(4, { blocked: [] }).blocked);
    setSpam(val(5, null));
    setRemovals(val(6, { requests: [] }).requests);
    setUsers(val(7, { users: [] }).users);
    setAudit(val(8, { logs: [] }).logs);
    setFailed(val(9, { jobs: [] }).jobs);
    setIndexes(val(10, { indexes: [] }).indexes);
    setAnalytics(val(11, null));
    setEncryption(val(2, { encryptionEnabled: null }).encryptionEnabled);
    const failedLoad = results.find(r => r.status === 'rejected');
    if (failedLoad) notify('bad', failedLoad.reason.message);
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  async function act(fn, okText) {
    setBusy(true);
    setMessage(null);
    try { await fn(); if (okText) notify('ok', okText); await refresh(); }
    catch (e) { notify('bad', e.message); }
    finally { setBusy(false); }
  }

  const toggleCrawler = () => {
    const paused = dash?.crawler?.paused;
    act(() => api(paused ? '/crawler/resume' : '/crawler/pause', { method: 'POST' }), paused ? 'Crawler resumed.' : 'Crawler paused.');
  };
  const toggleProvider = p => act(() => api(`/admin/providers/${p.name}`, { method: 'PATCH', body: { enabled: !p.enabled } }), `${p.label} ${p.enabled ? 'disabled' : 'enabled'}.`);
  const blockDomain = e => {
    e.preventDefault();
    act(async () => { await api('/admin/blocked-domains', { method: 'POST', body: { domain: blockInput, reason: blockReason || undefined } }); setBlockInput(''); setBlockReason(''); }, 'Domain blocked and removed from the index.');
  };
  const unblock = domain => act(() => api('/admin/blocked-domains/' + encodeURIComponent(domain), { method: 'DELETE' }), `${domain} unblocked.`);
  const decideRemoval = (id, decision) => act(() => api(`/admin/removal-requests/${id}`, { method: 'POST', body: { decision } }), `Request ${decision}.`);
  const setUserStatus = (u, status) => act(() => api(`/admin/users/${u.id}`, { method: 'PATCH', body: { status } }), `${u.email} set to ${status}.`);
  const createUser = e => {
    e.preventDefault();
    act(async () => {
      await api('/admin/users', { method: 'POST', body: { email: newEmail, password: newPassword, name: newName || undefined, role: newRole } });
      setNewEmail(''); setNewName(''); setNewPassword('');
    }, `Account ${newEmail} created.`);
  };
  const saveSetting = e => {
    e.preventDefault();
    act(async () => {
      const { settings: next } = await api('/admin/settings', { method: 'PATCH', body: { settings: { [settingKey]: settingValue } } });
      setSettings(next);
    }, `Setting ${settingKey} saved.`);
  };
  const logout = async () => {
    await fetch('/api/v1/auth/logout', { method: 'POST', headers: { 'x-csrf-token': csrfToken() } }).catch(() => {});
    router.push('/login');
    router.refresh();
  };

  const t = dash?.totals;
  const settingValueFromKey = k => settings.find(s => s.key === k)?.value ?? '';

  return (
    <main>
      <header className="top">
        <a href="/"><img src="/logo.png" alt="NexWeb home" width="160" height="48" /></a>
        <b>Admin Dashboard</b>
        <span className="meta" style={{ marginLeft: 'auto' }}>{user.email}</span>
        <a href="/webmaster">Webmaster portal</a>
        <button className="btn ghost small" onClick={logout}>Sign out</button>
      </header>

      {message && <p className={message.type === 'bad' ? 'alert' : 'note'} role="status">{message.text}</p>}

      {t && (
        <div className="grid">
          <div className="stat"><b>{t.discoveredUrls}</b><span>Discovered URLs</span></div>
          <div className="stat"><b>{t.crawledPages}</b><span>Crawled pages</span></div>
          <div className="stat"><b>{t.indexedDocuments ?? '—'}</b><span>Indexed documents (OpenSearch)</span></div>
          <div className="stat"><b>{dash.crawler.queue?.waiting ?? '—'}</b><span>Pending crawl queue</span></div>
          <div className="stat"><b>{dash.crawler.queue?.failed ?? '—'}</b><span>Failed crawl queue</span></div>
          <div className="stat"><b>{dash.crawler.activeWorkers}</b><span>Active crawler workers</span></div>
          <div className="stat"><b>{dash.search.totalRequests}</b><span>Search requests</span></div>
          <div className="stat"><b>{dash.search.requestsLast24h}</b><span>Search requests (24h)</span></div>
          <div className="stat"><b>{dash.search.externalResultsLast24h}</b><span>External results served (24h)</span></div>
          <div className="stat"><b>{t.pendingRemovalRequests}</b><span>Pending removal requests</span></div>
          <div className="stat"><b>{spam?.count ?? '—'}</b><span>High-spam documents</span></div>
          <div className="stat"><b>{t.users}</b><span>Users</span></div>
        </div>
      )}

      <div className="card wide">
        <h3>Crawler controls</h3>
        <div className="row">
          <button className="btn" disabled={busy} onClick={toggleCrawler}>{dash?.crawler?.paused ? 'Resume crawler' : 'Pause crawler'}</button>
          <span className="meta">State: {dash?.crawler?.paused ? 'paused' : 'running'}. Queue: {JSON.stringify(dash?.crawler?.queue || {})}</span>
        </div>
        {failed.length > 0 && (
          <table>
            <thead><tr><th>Job</th><th>URL</th><th>Attempts</th><th>Error</th></tr></thead>
            <tbody>
              {failed.slice(0, 15).map(j => (
                <tr key={j.id}><td>{j.name} #{j.id}</td><td>{j.url}</td><td>{j.attempts}</td><td>{j.failedReason || '—'}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {health && (
        <div className="card wide">
          <h3>System health <span className={cls(health.status)}>— {health.status}</span></h3>
          <table>
            <thead><tr><th>Service</th><th>Status</th><th>Detail</th></tr></thead>
            <tbody>
              <tr><td>OpenSearch</td><td className={cls(health.services.opensearch.status)}>{health.services.opensearch.status}</td><td>{health.services.opensearch.cluster || health.services.opensearch.error || ''} {health.services.opensearch.nodes != null ? `· ${health.services.opensearch.nodes} node(s)` : ''}</td></tr>
              <tr><td>MySQL</td><td className={cls(health.services.mysql.status)}>{health.services.mysql.status}</td><td>{health.services.mysql.error || ''}</td></tr>
              <tr><td>Redis</td><td className={cls(health.services.redis.status)}>{health.services.redis.status}</td><td>{health.services.redis.latencyMs != null ? `${health.services.redis.latencyMs} ms` : health.services.redis.error || ''}</td></tr>
            </tbody>
          </table>
        </div>
      )}

      <div className="card wide">
        <h3>Search analytics — last 14 days</h3>
        {!analytics?.available ? (
          <p className="note">Search analytics are not available right now. The analytics index is empty or OpenSearch is unreachable.</p>
        ) : (
          <>
            <div className="grid">
              <div className="stat"><b>{analytics.totals.searches}</b><span>Searches (14 days)</span></div>
              <div className="stat"><b>{analytics.totals.avgTookMs} ms</b><span>Average response time</span></div>
              <div className="stat"><b>{analytics.totals.externalResults}</b><span>External results shown</span></div>
              <div className="stat"><b>{analytics.zeroResultQueries.length}</b><span>Zero-result queries tracked</span></div>
            </div>
            <div className="chart" aria-label="Searches per day">
              {analytics.daily.map((d, i, arr) => {
                const max = Math.max(1, ...arr.map(x => x.searches));
                return (
                  <div className="bar" key={d.date} title={`${d.date}: ${d.searches} searches`}>
                    <div className="bar-fill" style={{ height: `${Math.max(2, Math.round((d.searches / max) * 100))}%` }} />
                    <span className="bar-label">{d.date.slice(5)}</span>
                  </div>
                );
              })}
            </div>
            <div className="two-col">
              <div>
                <h3>Top queries</h3>
                <table>
                  <thead><tr><th>Query</th><th>Searches</th></tr></thead>
                  <tbody>
                    {analytics.topQueries.length
                      ? analytics.topQueries.map(q => <tr key={q.query}><td>{q.query}</td><td>{q.searches}</td></tr>)
                      : <tr><td colSpan={2}>No searches yet.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div>
                <h3>Zero-result queries</h3>
                <table>
                  <thead><tr><th>Query</th><th>Searches</th></tr></thead>
                  <tbody>
                    {analytics.zeroResultQueries.length
                      ? analytics.zeroResultQueries.map(q => <tr key={q.query}><td>{q.query}</td><td>{q.searches}</td></tr>)
                      : <tr><td colSpan={2}>None.</td></tr>}
                  </tbody>
                </table>
              </div>
              <div>
                <h3>Domains in internal results</h3>
                <table>
                  <thead><tr><th>Domain</th><th>Appearances</th></tr></thead>
                  <tbody>
                    {analytics.topDomains.length
                      ? analytics.topDomains.map(d => <tr key={d.domain}><td>{d.domain}</td><td>{d.appearances}</td></tr>)
                      : <tr><td colSpan={2}>No data yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}
      </div>

      <div className="card wide">
        <h3>Search indexes</h3>
        <p className="note">NexWeb keeps each part of its index in a separate OpenSearch index behind an alias. Documents hold the crawled web pages. Links hold the link graph. Domain documents hold page counts and reputation.</p>
        <table>
          <thead><tr><th>Index</th><th>Alias</th><th>OpenSearch index</th><th>Documents</th><th>Status</th></tr></thead>
          <tbody>
            {indexes.map(ix => (
              <tr key={ix.key}>
                <td>{ix.label}</td>
                <td><code>{ix.alias}</code></td>
                <td>{ix.index ? <code>{ix.index}</code> : '—'}</td>
                <td>{ix.documents != null ? ix.documents : '—'}</td>
                <td className={ix.status === 'ok' ? 'ok' : 'bad'}>{ix.status}{ix.error ? ' — ' + ix.error : ''}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {dash?.quality && (
        <div className="card wide">
          <h3>Search quality</h3>
          <p className="meta">Average quality score: {dash.quality.avgQualityScore != null ? dash.quality.avgQualityScore.toFixed(3) : '—'} · Average spam score: {dash.quality.avgSpamScore != null ? dash.quality.avgSpamScore.toFixed(3) : '—'}</p>
          <p className="meta">{dash.quality.topLanguages.map(l => `${l.language}: ${l.count}`).join(' · ') || 'No language data yet.'}</p>
        </div>
      )}

      <div className="card wide">
        <h3>External providers</h3>
        <p className="note">External providers add supplementary results in a separate section. They are never stored in the NexWeb index and a failure never breaks internal search.</p>
        {encryption === false && <p className="note warn">ENCRYPTION_KEY is not set. Provider settings and other stored secrets are not encrypted at rest. Set ENCRYPTION_KEY to a 32-byte key.</p>}
        <table>
          <thead><tr><th>Provider</th><th>Status</th><th>Env default</th><th /></tr></thead>
          <tbody>
            {providers.map(p => (
              <tr key={p.name}>
                <td>{p.label}<div className="meta">{p.note}{p.configKeys?.length ? ` Settings: ${p.configKeys.join(', ')} (values hidden).` : ''}</div></td>
                <td className={p.enabled ? 'ok' : 'warn'}>{p.enabled ? 'enabled' : 'disabled'}{p.overriddenInDb ? ' (dashboard)' : ''}</td>
                <td>{p.envFlag}={String(p.envDefault)}</td>
                <td><button className="btn small ghost" disabled={busy} onClick={() => toggleProvider(p)}>{p.enabled ? 'Disable' : 'Enable'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="card wide">
        <h3>System settings</h3>
        <p className="note">Settings are stored in MySQL and read by the API and crawler within 30 seconds. external_min_results controls when supplemental external results are requested. recrawl_days sets the delay before a page is crawled again. safe_search_default applies when a user does not pick a Safe Search level.</p>
        <form className="row" onSubmit={saveSetting}>
          <label>Setting
            <select value={settingKey} onChange={e => { setSettingKey(e.target.value); setSettingValue(settingValueFromKey(e.target.value) || ''); }}>
              <option value="crawler_enabled">crawler_enabled (true / false)</option>
              <option value="external_min_results">external_min_results (integer 0-50)</option>
              <option value="safe_search_default">safe_search_default (off / moderate / strict)</option>
              <option value="recrawl_days">recrawl_days (integer 1-365)</option>
            </select>
          </label>
          <input type="text" placeholder="Value" value={settingValue} onChange={e => setSettingValue(e.target.value)} required />
          <button className="btn" disabled={busy}>Save</button>
        </form>
        {settings.length > 0 && (
          <table>
            <thead><tr><th>Key</th><th>Value</th><th>Updated</th></tr></thead>
            <tbody>{settings.map(s => <tr key={s.key}><td>{s.key}</td><td>{s.value}</td><td>{fmt(s.updatedAt)}</td></tr>)}</tbody>
          </table>
        )}
      </div>

      <div className="card wide">
        <h3>Blocked domains</h3>
        <form className="row" onSubmit={blockDomain}>
          <input type="text" placeholder="spam.example" value={blockInput} onChange={e => setBlockInput(e.target.value)} required />
          <input type="text" placeholder="Reason (optional)" value={blockReason} onChange={e => setBlockReason(e.target.value)} />
          <button className="btn danger" disabled={busy}>Block domain</button>
        </form>
        {blocked.length > 0 && (
          <table>
            <thead><tr><th>Domain</th><th>Reason</th><th>Blocked</th><th /></tr></thead>
            <tbody>
              {blocked.map(b => (
                <tr key={b.domain}><td>{b.domain}</td><td>{b.reason || '—'}</td><td>{fmt(b.createdAt)}</td><td><button className="btn small ghost" disabled={busy} onClick={() => unblock(b.domain)}>Unblock</button></td></tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card wide">
        <h3>Removal requests</h3>
        {!removals.length && <p className="note">No removal requests.</p>}
        {removals.length > 0 && (
          <table>
            <thead><tr><th>Domain</th><th>URL</th><th>Reason</th><th>Status</th><th>Created</th><th /></tr></thead>
            <tbody>
              {removals.map(r => (
                <tr key={r.id}>
                  <td>{r.domain}</td><td>{r.url || 'Whole domain'}</td><td>{r.reason}</td><td>{r.status}</td><td>{fmt(r.createdAt)}</td>
                  <td>{r.status === 'pending' && (
                    <>
                      <button className="btn small danger" disabled={busy} onClick={() => decideRemoval(r.id, 'approved')}>Approve</button>{' '}
                      <button className="btn small ghost" disabled={busy} onClick={() => decideRemoval(r.id, 'rejected')}>Reject</button>
                    </>
                  )}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="card wide">
        <h3>Users</h3>
        <p className="note">Search does not need an account. Accounts exist only for the admin dashboard and the webmaster portal. Create them here.</p>
        <form className="row" onSubmit={createUser}>
          <input type="email" placeholder="Email" value={newEmail} onChange={e => setNewEmail(e.target.value)} required maxLength={255} />
          <input type="text" placeholder="Name (optional)" value={newName} onChange={e => setNewName(e.target.value)} maxLength={120} />
          <input type="password" placeholder="Password (10+ characters)" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={10} maxLength={200} autoComplete="new-password" />
          <select value={newRole} onChange={e => setNewRole(e.target.value)}>
            <option value="webmaster">Webmaster</option>
            <option value="admin">Admin</option>
          </select>
          <button className="btn" disabled={busy}>Create account</button>
        </form>
        <table>
          <thead><tr><th>Email</th><th>Name</th><th>Role</th><th>Status</th><th>Created</th><th /></tr></thead>
          <tbody>
            {users.map(u => (
              <tr key={u.id}>
                <td>{u.email}</td><td>{u.name || '—'}</td><td>{u.role}</td><td className={u.status === 'active' ? 'ok' : 'bad'}>{u.status}</td><td>{fmt(u.createdAt)}</td>
                <td><button className="btn small ghost" disabled={busy} onClick={() => setUserStatus(u, u.status === 'active' ? 'disabled' : 'active')}>{u.status === 'active' ? 'Disable' : 'Enable'}</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {spam?.documents?.length > 0 && (
        <div className="card wide">
          <h3>Spam reports — top flagged documents</h3>
          <table>
            <thead><tr><th>URL</th><th>Title</th><th>Spam score</th></tr></thead>
            <tbody>{spam.documents.map(d => <tr key={d.url}><td>{d.url}</td><td>{d.title}</td><td>{d.spamScore?.toFixed(3)}</td></tr>)}</tbody>
          </table>
        </div>
      )}

      <div className="card wide">
        <h3>Audit logs</h3>
        <table>
          <thead><tr><th>When</th><th>Actor</th><th>Action</th><th>Target</th><th>IP</th></tr></thead>
          <tbody>
            {audit.map(l => (
              <tr key={l.id}><td>{fmt(l.createdAt)}</td><td>{l.actor}</td><td>{l.action}</td><td>{l.target || '—'}</td><td>{l.ip || '—'}</td></tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}
