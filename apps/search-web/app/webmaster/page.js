import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import WebmasterClient from './client';

const API = process.env.API_URL || 'http://localhost:4000';

export const metadata = { title: 'NexWeb Webmaster Portal' };

export default async function WebmasterPage() {
  const cookieHeader = (await cookies()).toString();
  let user = null;
  try {
    const res = await fetch(`${API}/api/v1/auth/me`, { headers: { cookie: cookieHeader }, cache: 'no-store' });
    if (res.ok) user = (await res.json()).user;
  } catch {}
  if (!user) redirect('/login?next=/webmaster');
  return <WebmasterClient user={user} />;
}
