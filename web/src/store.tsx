import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import type { AppState } from './types';
import { api, setClockOffset } from './lib';

interface Ctx {
  state: AppState | null;
  loading: boolean;
  connected: boolean;
  reload: () => Promise<void>;
  setUnauth: () => void;
  logout: () => Promise<void>;
}
const AppCtx = createContext<Ctx>(null as unknown as Ctx);
export const useApp = () => useContext(AppCtx);

export function AppProvider({ children, onUnauth }: { children: ReactNode; onUnauth?: () => void }) {
  const [state, setState] = useState<AppState | null>(null);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(false);
  const sock = useRef<Socket | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const reload = useCallback(async () => {
    try {
      const st = await api<AppState>('GET', '/state');
      setClockOffset(st.serverTime);
      setState(st);
    } catch (e) {
      if ((e as { status?: number }).status === 401) setState(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void reload(); }, [reload]);

  const authed = !!state;
  useEffect(() => {
    if (!authed) return;
    const s = io({ transports: ['websocket', 'polling'] });
    sock.current = s;
    const refresh = () => {
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void reload(), 120);
    };
    s.on('connect', () => { setConnected(true); refresh(); });
    s.on('disconnect', () => setConnected(false));
    s.on('state:changed', refresh);
    return () => { s.close(); setConnected(false); };
  }, [authed, reload]);

  const logout = useCallback(async () => {
    try { await api('POST', '/auth/logout'); } catch { /* ignore */ }
    setState(null);
    onUnauth?.();
  }, [onUnauth]);

  return (
    <AppCtx.Provider value={{ state, loading, connected, reload, setUnauth: () => setState(null), logout }}>
      {children}
    </AppCtx.Provider>
  );
}
