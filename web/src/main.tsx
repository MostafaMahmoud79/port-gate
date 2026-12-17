import React from 'react';
import { createRoot, hydrateRoot } from 'react-dom/client';
import './fonts.css';
import './styles.css';
import App from './App';
import { parseBoot } from './boot';
import { applyTheme, initialTheme } from './theme';

applyTheme(initialTheme());

// The entry splash is pure CSS and hides itself at 960 ms. Once React owns the
// screen, drop the node so nothing sits over the app.
const splash = document.getElementById('pg-splash');
if (splash) window.setTimeout(() => { splash.remove(); }, 1000);

const boot = parseBoot('__BOOT__' in window ? window.__BOOT__ : null);

// The worker caches only static assets and the offline notice. Session pages and
// shift records always need an internet connection.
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
    <App boot={boot} />
  </React.StrictMode>
);

// The server already rendered this route, so adopt that markup instead of
// throwing it away and repainting.
if (el.childElementCount > 0 && boot) hydrateRoot(el, tree);
else createRoot(el).render(tree);

// Tell the painted shell the app is alive; if this never runs, the shell
// reloads itself once with a cache-busting query instead of sitting empty.
const markHydrated = () => {
  el.setAttribute('data-hydrated', '1');
  window.dispatchEvent(new Event('pg:hydrated'));
};
if (document.readyState === 'complete') markHydrated();
else window.addEventListener('load', markHydrated, { once: true });

