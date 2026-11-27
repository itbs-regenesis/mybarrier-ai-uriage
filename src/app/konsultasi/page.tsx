import { redirect } from 'next/navigation';

/** Old address of the analysis; the experience now lives at the root. */
export default function ConsultationRedirect() {
  redirect('/');
}
