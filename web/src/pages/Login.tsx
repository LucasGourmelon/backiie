import { useState, type FormEvent } from 'react';
import { api, errMsg } from '../lib';
import { Alert, Field } from '../ui';
import { useApp } from '../store';

export default function Login() {
  const { reload } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true); setError('');
    try {
      await api('POST', '/auth/login', { username, password });
      await reload();
    } catch (err) {
      setError(errMsg(err));
      setBusy(false);
    }
  }

  return (
    <main className="login">
      <section className="card">
        <div className="card-body">
          <img src="/logo-backyard.png" alt="Backyard de l’ENSIIE" />
          <div className="eyebrow">Backyard de l’ENSIIE</div>
          <h1 style={{ fontSize: 40, marginBottom: 6 }}>Connexion</h1>
          <p className="desc" style={{ marginBottom: 18 }}>Chaque passage compte.</p>
          <form className="stack" onSubmit={submit}>
            <Field label="Identifiant"><input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus required /></Field>
            <Field label="Mot de passe"><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" required /></Field>
            {error && <Alert>{error}</Alert>}
            <button className="button primary full" disabled={busy}>{busy ? 'Connexion…' : 'Entrer dans la course'}</button>
            <a className="button full" href="/">Suivi public de la course</a>
          </form>
        </div>
      </section>
    </main>
  );
}

