'use client';

import { useSearchParams, useRouter } from 'next/navigation';
import { Suspense, useState } from 'react';

function ResetForm() {
  const params = useSearchParams(); const router = useRouter(); const token = params.get('token') || '';
  const [password, setPassword] = useState(''); const [confirmPassword, setConfirmPassword] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e) { e.preventDefault(); setBusy(true); setError(''); try { const r = await fetch('/api/v1/auth/reset-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, password, confirmPassword }) }); const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Reset failed'); setMessage(d.message); setTimeout(() => router.push('/login'), 1200); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  return <div className="card login-card"><h1>Set a new password</h1><form className="plain" onSubmit={submit}><div className="row"><input type="password" placeholder="New password" value={password} onChange={e => setPassword(e.target.value)} required maxLength={200} autoComplete="new-password" /></div><div className="row"><input type="password" placeholder="Confirm new password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required maxLength={200} autoComplete="new-password" /></div><p className="note">Use 10 or more characters with upper case, lower case, a number and a symbol.</p>{error && <p className="alert">{error}</p>}{message && <p className="note">{message}</p>}<button className="btn wide" disabled={busy || !token}>{busy ? 'Saving...' : 'Reset password'}</button></form></div>;
}
export default function ResetPasswordPage() { return <main className="home auth"><a href="/"><img className="hero-logo small" src="/logo.png" alt="NexWeb" width="260" height="102" /></a><Suspense fallback={<p className="note">Loading...</p>}><ResetForm /></Suspense></main>; }
