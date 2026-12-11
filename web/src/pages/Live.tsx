import { useState } from 'react';
import { Check, Copy, Timer } from 'lucide-react';
import { useApp } from '../store';
import { Btn, Card, PageHead } from '../ui';
import { PUBLIC_URL } from '../lib';
import LiveBoard from './LiveBoard';

export default function Live({ go }: { go: (p: string) => void }) {
  const { state } = useApp();
  const { runners, event, me } = state!;
  const canTime = me.role === 'organisateur' || me.role === 'chrono';
  const url = PUBLIC_URL;
  const [copied, setCopied] = useState(false);

  async function copy() {
    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { /* presse-papiers indisponible */ }
  }

  return (
    <div className="stack">
      <PageHead eyebrow={`${event.name} · ${event.distance_km} km`} title="Course en direct"
        action={canTime ? <Btn variant="primary" onClick={() => go('chrono')}><Timer size={16} aria-hidden="true" /> Chronométrer</Btn> : undefined} />
      <LiveBoard runners={runners} event={event} overdueMs={state!.overdue_ms} />
      <Card title="Suivi public" sub="Page ouverte à tous, sans connexion. Écran 16:9 pour la salle : /ecran">
        <div className="row" style={{ gap: 18, alignItems: 'center' }}>
          <img className="qr" src="/qr-live.png" alt="QR code vers la page de suivi en direct" />
          <div className="stack" style={{ gap: 8 }}>
            <a href={url} target="_blank" rel="noreferrer">{url}</a>
            <div className="row"><Btn size="small" onClick={copy}>{copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />} {copied ? 'Lien copié' : 'Copier le lien'}</Btn></div>
          </div>
        </div>
      </Card>
    </div>
  );
}
