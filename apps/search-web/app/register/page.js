'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';

export default function RegisterPage() {
  const [challenge, setChallenge] = useState(null);
  const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '', captchaAnswer: '' });
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function loadChallenge() {
    const res = await fetch('/api/v1/auth/register-challenge', { cache: 'no-store' });
    setChallenge(await res.json());
  }
  useEffect(() => { loadChallenge().catch(() => setMessage({ bad: true, text: 'Could not load the bot check.' })); }, []);
  const change = e => setForm({ ...form, [e.target.name]: e.target.value });
  async function submit(e) {
    e.preventDefault(); setBusy(true); setMessage(null);
    try {
      const res = await fetch('/api/v1/auth/register', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...form, captchaAnswer: Number(form.captchaAnswer), captchaExpected: challenge?.answer }) });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Registration failed');
      setMessage({ text: data.message });
    } catch (e) { setMessage({ bad: true, text: e.message }); }
    finally { setBusy(false); }
  }
  return <main className="home auth"><a href="/"><img className="hero-logo small" src="/logo.png" alt="NexWeb" width="260" height="102" /></a><div className="card login-card"><h1>Create a Webmaster account</h1><p className="note">Use your account to manage your verified websites. You must verify your email before using the Webmaster Portal.</p><form className="plain" onSubmit={submit}><div className="row"><input name="name" placeholder="Full name" value={form.name} onChange={change} required maxLength={120} autoComplete="name" /></div><div className="row"><input name="email" type="email" placeholder="Email" value={form.email} onChange={change} required maxLength={255} autoComplete="email" /></div><div className="row"><input name="password" type="password" placeholder="Password" value={form.password} onChange={change} required maxLength={200} autoComplete="new-password" /></div><p className="note">Use 10 or more characters with upper case, lower case, a number and a symbol.</p><div className="row"><input name="confirmPassword" type="password" placeholder="Confirm password" value={form.confirmPassword} onChange={change} required maxLength={200} autoComplete="new-password" /></div><div className="row"><label>Bot check: {challenge?.question || 'Loading...'}<input name="captchaAnswer" inputMode="numeric" placeholder="Answer" value={form.captchaAnswer} onChange={change} required /></label></div>{message && <p className={message.bad ? 'alert' : 'note'} role="alert">{message.text}</p>}<button className="btn wide" disabled={busy || !challenge}>{busy ? 'Creating...' : 'Create account'}</button></form><p className="note"><Link href="/login">Already have an account? Sign in</Link></p></div></main>;
}
