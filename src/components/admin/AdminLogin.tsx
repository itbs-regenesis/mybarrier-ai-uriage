'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import * as copy from '@/copy/id';
import { api, ApiClientError } from '@/lib/api';

export function AdminLogin() {
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/admin/login', { body: { password } });
      router.refresh();
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : 'INTERNAL';
      setError(
        code === 'UNAUTHENTICATED' ? copy.admin.loginInvalid : (copy.errors[code] ?? copy.errors.INTERNAL!),
      );
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card page-enter" onSubmit={submit} aria-labelledby="admin-login-title">
      <div className="eyebrow">{copy.admin.title}</div>
      <h1 id="admin-login-title" className="title-lg">
        {copy.admin.loginTitle}
      </h1>
      <p className="muted">{copy.admin.loginSubtitle}</p>
      <div className="field" style={{ marginTop: 16 }}>
        <label htmlFor="admin-pw">{copy.admin.password}</label>
        <input
          id="admin-pw"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          data-testid="admin-password"
        />
      </div>
      {error && (
        <p className="error-text" role="alert">
          {error}
        </p>
      )}
      <button
        className="btn btn-primary btn-shine"
        type="submit"
        disabled={busy || !password}
        style={{ marginTop: 18, width: '100%' }}
        data-testid="admin-login"
      >
        {copy.admin.login}
      </button>
    </form>
  );
}
