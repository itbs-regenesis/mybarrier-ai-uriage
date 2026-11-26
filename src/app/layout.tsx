import type { Metadata, Viewport } from 'next';
import { headers } from 'next/headers';
import '@fontsource-variable/jost/wght.css';
import './globals.css';

export const metadata: Metadata = {
  title: 'URIAGE AI-Based Skin Barrier Analysis',
  description: 'Konsultasi skincare edukatif URIAGE di Guardian. Bukan diagnosis medis.',
  robots: { index: false, follow: false },
  manifest: '/manifest.webmanifest',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#003a8c',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  // Reading the request headers makes every page dynamic, so Next applies the per-request CSP nonce.
  await headers();
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
