import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';
import App from './App';
import PublicLive from './pages/PublicLive';
import ScreenLive from './pages/ScreenLive';
import { AppProvider } from './store';

// Pages sans connexion (aucun appel authentifié, pas de WebSocket) : /live (suivi) et /ecran (écran de salle 16:9).
const path = window.location.pathname.replace(/\/+$/, '');
const isPublic = path === '/live';
const isScreen = path === '/ecran';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {isScreen ? (
      <ScreenLive />
    ) : isPublic ? (
      <PublicLive />
    ) : (
      <AppProvider>
        <App />
      </AppProvider>
    )}
  </StrictMode>,
);
