'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import * as copy from '@/copy/id';
import { api, ApiClientError } from '@/lib/api';

export function LoginForm() {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/login', { body: { username: username.trim(), password } });
      router.replace('/toko');
      router.refresh();
    } catch (err) {
      const code = err instanceof ApiClientError ? err.code : 'INTERNAL';
      setError(
        code === 'RATE_LIMITED'
          ? copy.auth.locked
          : code === 'INVALID_CREDENTIALS' || code === 'VALIDATION'
            ? copy.auth.invalid
            : (copy.errors[code] ?? copy.errors.INTERNAL!),
      );
      setPassword('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form className="card fade-in" onSubmit={submit} aria-labelledby="login-title">
      <div className="eyebrow">{copy.app.name}</div>
      <h1 id="login-title" className="title-lg">
        {copy.auth.title}
      </h1>
      <p className="muted">{copy.auth.subtitle}</p>
      <div className="stack" style={{ marginTop: 16 }}>
        <div className="field">
          <label htmlFor="username">{copy.auth.username}</label>
          <input
            id="username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            required
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="password">{copy.auth.password}</label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      </div>
      {error && (
        <p className="error-text" role="alert" style={{ marginTop: 12 }}>
          {error}
        </p>
      )}
      <button
        className="btn btn-primary"
        type="submit"
        disabled={busy}
        style={{ marginTop: 18, width: '100%' }}
        data-testid="login-submit"
      >
        {copy.auth.submit}
      </button>
    </form>
  );
}
