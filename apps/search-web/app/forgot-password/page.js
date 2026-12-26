'use client';

import { useState } from 'react';
import Link from 'next/link';

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState(''); const [message, setMessage] = useState(''); const [error, setError] = useState(''); const [busy, setBusy] = useState(false);
  async function submit(e) { e.preventDefault(); setBusy(true); setError(''); setMessage(''); try { const r = await fetch('/api/v1/auth/forgot-password', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) }); const d = await r.json(); if (!r.ok) throw new Error(d.error || 'Request failed'); setMessage(d.message); } catch (e) { setError(e.message); } finally { setBusy(false); } }
  return <main className="home auth"><a href="/"><img className="hero-logo small" src="/logo.png" alt="NexWeb" width="260" height="102" /></a><div className="card login-card"><h1>Forgot password</h1><p className="note">Enter your account email. We will send a reset link if the account exists.</p><form className="plain" onSubmit={submit}><div className="row"><input type="email" placeholder="Email" value={email} onChange={e => setEmail(e.target.value)} required maxLength={255} autoComplete="email" /></div>{error && <p className="alert">{error}</p>}{message && <p className="note">{message}</p>}<button className="btn wide" disabled={busy}>{busy ? 'Sending...' : 'Send reset link'}</button></form><p className="note"><Link href="/login">Back to sign in</Link></p></div></main>;
}
