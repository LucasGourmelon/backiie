import { useEffect } from 'react';
import { LogIn, WifiOff } from 'lucide-react';
import LiveBoard from './LiveBoard';
import { Spinner } from '../ui';
import { PUBLIC_HOST } from '../lib';
import { POLL_MS, usePublicLive } from '../usePublicLive';
import type { EventCfg } from '../types';

/** Suivi en direct accessible à tous, sans connexion (accueil du site). */
export default function PublicLive() {
  const { data, offline, updated } = usePublicLive();
  useEffect(() => { document.title = 'Suivi en direct — Backyard de l’ENSIIE'; }, []);

  if (!data) return offline ? <div className="loading"><WifiOff size={18} aria-hidden="true" /> Impossible de charger le suivi. Nouvelle tentative…</div> : <Spinner />;

  const ev = data.event as EventCfg;
  return (
    <div className="public">
      <header className="public-head">
        <img src="/logo-backyard.png" alt="Backyard de l’ENSIIE" />
        <div className="public-meta">
          <span className={'live-pill' + (offline ? ' off' : '')} style={{ display: 'inline-flex' }}><i />{offline ? 'CONNEXION PERDUE' : 'EN DIRECT'}</span>
          <a className="button small" href="/connexion"><LogIn size={14} aria-hidden="true" /> Connexion organisation</a>
        </div>
      </header>
      <main className="public-main">
        <div className="page-head">
          <div>
            <div className="eyebrow">{ev.name} · {ev.location} · {ev.distance_km} km par boucle</div>
            <h1>Course en direct</h1>
            <p className="desc">Un départ toutes les {ev.interval_minutes} minutes. Qui n’est pas revenu avant le départ suivant est éliminé.</p>
          </div>
        </div>
        <LiveBoard runners={data.runners} event={ev} overdueMs={data.overdue_ms} challenge={data.challenge} />
        <footer className="public-foot">
          <img className="qr" src="/qr-live.png" alt={`QR code vers ${PUBLIC_HOST}`} />
          <div>
            <p><b>{PUBLIC_HOST}</b></p>
            <p className="muted small">Mise à jour automatique toutes les {POLL_MS / 1000} s{updated ? ` · dernière à ${updated.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : ''}.</p>
          </div>
        </footer>
      </main>
    </div>
  );
}
