'use client';

export default function GlobalError({ reset }: { error: Error; reset: () => void }) {
  return (
    <html lang="id">
      <body style={{ fontFamily: 'Arial, sans-serif', padding: 40, textAlign: 'center' }}>
        <h1>Terjadi kesalahan</h1>
        <button onClick={reset} style={{ minHeight: 48, padding: '0 24px' }}>
          Coba lagi
        </button>
      </body>
    </html>
  );
}
