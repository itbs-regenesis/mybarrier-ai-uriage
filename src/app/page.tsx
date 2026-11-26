import { redirect } from 'next/navigation';
import { currentUser } from '@/server/auth/current';

export default async function Home() {
  const user = await currentUser();
  if (!user) redirect('/masuk');
  redirect('/toko');
}
