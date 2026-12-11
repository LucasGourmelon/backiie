import { useEffect, useState } from 'react';
import { setClockOffset } from './lib';
import type { EventCfg, Runner } from './types';

export interface PublicData {
  serverTime: string; overdue_ms: number; challenge: string | null;
  event: Pick<EventCfg, 'name' | 'location' | 'distance_km' | 'event_date' | 'start_time' | 'current_lap' | 'max_laps' | 'interval_minutes' | 'lap_started_at' | 'finished'>;
  runners: Runner[];
}

export const POLL_MS = 5000;

/** Interroge le suivi public (sans connexion) toutes les 5 s ; en pause quand l'onglet est caché. */
export function usePublicLive() {
  const [data, setData] = useState<PublicData | null>(null);
  const [offline, setOffline] = useState(false);
  const [updated, setUpdated] = useState<Date | null>(null);

  useEffect(() => {
    let stop = false;
    async function load() {
      try {
        const res = await fetch('/api/public/live', { cache: 'no-store' });
        if (!res.ok) throw new Error(String(res.status));
        const d = (await res.json()) as PublicData;
        if (stop) return;
        setClockOffset(d.serverTime);
        setData(d); setOffline(false); setUpdated(new Date());
      } catch { if (!stop) setOffline(true); }
    }
    void load();
    const t = window.setInterval(() => { if (!document.hidden) void load(); }, POLL_MS);
    const onVisible = () => { if (!document.hidden) void load(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { stop = true; window.clearInterval(t); document.removeEventListener('visibilitychange', onVisible); };
  }, []);

  return { data, offline, updated };
}
