import { useEffect, useState } from 'react';
import { useApp } from './store';
import { Activity, Footprints, Settings, Timer, type LucideIcon } from 'lucide-react';
import { Btn, Spinner } from './ui';
import type { Role } from './types';
import Login from './pages/Login';
import PublicLive from './pages/PublicLive';
import Live from './pages/Live';
import Chrono from './pages/Chrono';
import Runners from './pages/Runners';
import Admin from './pages/Admin';

interface NavItem { id: string; icon: LucideIcon; label: string; roles: Role[] }
const NAV: NavItem[] = [
  { id: 'live', icon: Activity, label: 'Course en direct', roles: ['organisateur', 'chrono'] },
  { id: 'chrono', icon: Timer, label: 'Chronométrage', roles: ['organisateur', 'chrono'] },
  { id: 'runners', icon: Footprints, label: 'Coureurs & temps', roles: ['organisateur', 'chrono'] },
  { id: 'admin', icon: Settings, label: 'Organisation', roles: ['organisateur'] },
];

export default function App() {
  const { state, loading, connected, logout } = useApp();
  const [page, setPage] = useState('live');
  const role = state?.me.role;

  useEffect(() => {
    if (role) setPage(role === 'chrono' ? 'chrono' : 'live');
  }, [role]);

  if (loading) return <Spinner />;
  // Visiteur : la page publique est l'accueil ; le personnel se connecte sur /connexion.
  if (!state) return window.location.pathname.replace(/\/+$/, '') === '/connexion' ? <Login /> : <PublicLive />;

  const items = NAV.filter((n) => n.roles.includes(state.me.role));
  const current = items.some((i) => i.id === page) ? page : 'live';

  return (
    <div className="shell">
      <header className="topbar">
        <img src="/logo-backyard.png" alt="Backyard de l’ENSIIE" onClick={() => setPage('live')} />
        <span className="row">
          <span className={'live-pill' + (connected ? '' : ' off')} style={{ display: 'inline-flex' }}><i />{connected ? 'EN DIRECT' : 'HORS LIGNE'}</span>
          <Btn size="small" onClick={logout}>Quitter</Btn>
        </span>
      </header>
      <nav className="sidebar" aria-label="Navigation principale">
        <button className="brand" onClick={() => setPage('live')} aria-label="Accueil"><img src="/logo-backyard.png" alt="Backyard de l’ENSIIE" /></button>
        {items.map((n) => (
          <button key={n.id} className={'nav-item' + (current === n.id ? ' active' : '')} onClick={() => setPage(n.id)} aria-current={current === n.id ? 'page' : undefined}>
            <span className="ico"><n.icon size={20} aria-hidden="true" /></span><span className="lbl">{n.label}</span>
          </button>
        ))}
        <div className="side-foot">
          <span className={'live-pill' + (connected ? '' : ' off')}><i />{connected ? 'EN DIRECT' : 'HORS LIGNE'}</span>
          <span className="who">{state.me.display_name}</span>
          <Btn size="small" onClick={logout}>Déconnexion</Btn>
        </div>
      </nav>
      <main className="main">
        {current === 'live' && <Live go={setPage} />}
        {current === 'chrono' && <Chrono />}
        {current === 'runners' && <Runners />}
        {current === 'admin' && <Admin />}
      </main>
    </div>
  );
}
