import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth/current';
import { AppShell } from '@/components/AppShell';
import { LoginForm } from './LoginForm';

export default async function LoginPage() {
  if (await currentUser()) redirect('/toko');
  return (
    <AppShell>
      <div className="shell narrow">
        <LoginForm />
      </div>
    </AppShell>
  );
}
