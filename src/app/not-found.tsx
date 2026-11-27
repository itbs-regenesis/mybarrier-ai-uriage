import Link from 'next/link';

export default function NotFound() {
  return (
    <main className="screen" style={{ padding: 40, textAlign: 'center' }}>
      <h1 className="title-lg">Halaman tidak ditemukan</h1>
      <Link className="btn btn-primary" href="/">
        Kembali
      </Link>
    </main>
  );
}
