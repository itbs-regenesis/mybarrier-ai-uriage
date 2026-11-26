'use client';

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="screen" style={{ padding: 40, textAlign: 'center' }}>
      <h1 className="title-lg">Terjadi kesalahan</h1>
      <p className="muted">Data konsultasi di layar ini telah dibersihkan. Silakan mulai kembali.</p>
      <div className="row" style={{ justifyContent: 'center' }}>
        <button className="btn btn-primary" onClick={reset}>
          Coba lagi
        </button>
        <a className="btn btn-secondary" href="/toko">
          Kembali ke awal
        </a>
      </div>
    </main>
  );
}
