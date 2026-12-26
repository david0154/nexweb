'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';

function LoginForm() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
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
      const res = await fetch('/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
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
    <div className="card login-card">
      <h1>Sign in</h1>
      <p className="note">For the Admin dashboard and the Webmaster portal only. Searching does not need an account.</p>
      <form onSubmit={submit} className="plain">
        <div className="row">
          <input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={255} autoComplete="email" />
        </div>
        <div className="row">
          <input type="password" placeholder="Password" value={password} onChange={e => setPassword(e.target.value)} required maxLength={200} autoComplete="current-password" />
        </div>
        {error && <p className="alert" role="alert">{error}</p>}
        <div className="row">
          <button className="btn wide" type="submit" disabled={busy}>{busy ? 'Please wait...' : 'Sign in'}</button>
        </div>
      </form>
      <p className="note">No account? Ask an administrator. Search remains open to everyone with no sign-up.</p>
    </div>
  );
}

export default function Login() {
  return (
    <main className="home auth">
      <a href="/"><img className="hero-logo small" src="/logo.png" alt="NexWeb" width="260" height="102" /></a>
      <Suspense fallback={<p className="note">Loading...</p>}>
        <LoginForm />
      </Suspense>
    </main>
  );
}
