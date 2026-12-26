'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';

function Verify() { const token = useSearchParams().get('token') || ''; const [state, setState] = useState({ text: 'Verifying...' }); useEffect(() => { if (!token) { setState({ bad: true, text: 'Verification token is missing.' }); return; } fetch('/api/v1/auth/verify-email', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) }).then(async r => { const d = await r.json(); setState({ bad: !r.ok, text: d.message || d.error || 'Verification failed.' }); }).catch(() => setState({ bad: true, text: 'Verification failed.' })); }, [token]); return <div className="card login-card"><h1>Email verification</h1><p className={state.bad ? 'alert' : 'note'}>{state.text}</p><Link className="btn" href="/login">Go to sign in</Link></div>; }
export default function VerifyEmailPage() { return <main className="home auth"><a href="/"><img className="hero-logo small" src="/logo.png" alt="NexWeb" width="260" height="102" /></a><Suspense fallback={<p className="note">Loading...</p>}><Verify /></Suspense></main>; }
