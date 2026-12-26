import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AccountClient from './client';

export default async function AccountPage() {
  const cookieHeader = (await cookies()).toString();
  const res = await fetch(`${process.env.API_URL || 'http://localhost:4000'}/api/v1/auth/me`, { headers: { cookie: cookieHeader }, cache: 'no-store' });
  if (!res.ok) redirect('/login?next=/account');
  const data = await res.json();
  return <AccountClient user={data.user} />;
}
