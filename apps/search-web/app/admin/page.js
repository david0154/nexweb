import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import AdminClient from './client';

const API = process.env.API_URL || 'http://localhost:4000';

export const metadata = { title: 'NexWeb Admin Dashboard' };

export default async function AdminPage() {
  const cookieHeader = (await cookies()).toString();
  let user = null;
  try {
    const res = await fetch(`${API}/api/v1/auth/me`, { headers: { cookie: cookieHeader }, cache: 'no-store' });
    if (res.ok) user = (await res.json()).user;
  } catch {}
  if (!user) redirect('/login?next=/admin');
  if (user.role !== 'admin') {
    return (
      <main className="prose">
        <h1>Admin access required</h1>
        <p>This account does not have the administrator role.</p>
        <p><a href="/webmaster">Go to the Webmaster portal</a></p>
      </main>
    );
  }
  return <AdminClient user={user} />;
}
