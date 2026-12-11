import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import './fonts.css';
import './styles.css';
import App from './App';
import { setBoot } from './boot';
import { applyTheme, initialTheme } from './theme';

applyTheme(initialTheme());

const w = window as unknown as { __BOOT__?: any };
if (w.__BOOT__) setBoot(w.__BOOT__);

// The worker caches the shell and the last API reads, so the app opens with
// the network off after one visit.
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' })
      .then((reg) => {
        reg.update().catch(() => {});
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') reg.update().catch(() => {});
        });
      })
      .catch(() => {});
  });
}

const el = document.getElementById('root')!;
const tree = (
  <React.StrictMode>
    <App boot={w.__BOOT__ || null} />
  </React.StrictMode>
);

// The server already rendered this route, so adopt that markup instead of
// throwing it away and repainting.
if (el.childElementCount > 0 && w.__BOOT__) hydrateRoot(el, tree);
else createRoot(el).render(tree);

// Tell the painted shell the app is alive; if this never runs, the shell
// reloads itself once with a cache-busting query instead of sitting empty.
const markHydrated = () => {
  el.setAttribute('data-hydrated', '1');
  window.dispatchEvent(new Event('pg:hydrated'));
};
if (document.readyState === 'complete') markHydrated();
else window.addEventListener('load', markHydrated, { once: true });

