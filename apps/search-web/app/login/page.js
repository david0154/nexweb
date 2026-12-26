'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function LoginForm() {
  const [mode, setMode] = useState('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const params = useSearchParams();
  const next = (() => {
    const n = params.get('next') || '/webmaster';
    return n.startsWith('/') && !n.startsWith('//') ? n : '/webmaster';
  })();

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const body = mode === 'login' ? { email, password } : { email, password, name };
      const res = await fetch('/api/v1/auth/' + mode, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Request failed');
      router.push(data.user?.role === 'admin' ? '/admin' : next);
      router.refresh();
    } catch (err) {
      setError(err.message || 'Request failed');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ maxWidth: 420, width: '100%', textAlign: 'left' }}>
      <div className="tabs">
        <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>Sign in</button>
        <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); }}>Create account</button>
      </div>
      <form onSubmit={submit} className="plain">
        {mode === 'register' && (
          <div className="row">
            <input type="text" placeholder="Name (optional)" value={name} onChange={e => setName(e.target.value)} maxLength={120} autoComplete="name" />
          </div>
        )}
        <div className="row">
          <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={255} autoComplete="email" />
        </div>
        <div className="row">
          <input type="password" placeholder={mode === 'register' ? 'Password (at least 10 characters)' : 'Password'} value={password} onChange={e => setPassword(e.target.value)} required minLength={mode === 'register' ? 10 : 1} maxLength={200} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
        </div>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="row">
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Please wait...' : mode === 'login' ? 'Sign in' : 'Create account'}</button>
        </div>
      </form>
      <p className="note">Webmaster accounts manage site verification, sitemap submission and index status.</p>
    </div>
  );
}

export default function Login() {
  return (
    <main className="home">
      <img src="/logo.png" alt="NexWeb" width="300" height="90" />
      <Suspense fallback={<p className="note">Loading...</p>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
