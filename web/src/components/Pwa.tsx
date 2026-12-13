import { useEffect, useState } from 'react';
import { Download, WifiOff, Info, X } from 'lucide-react';

type T = (k: string, v?: Record<string, string | number>) => string;

/* Install and offline state for the PWA. The install prompt event arrives once,
   usually before any screen mounts, so it is caught at module load and screens
   subscribe to it rather than racing it. */

type Prompt = { prompt: () => Promise<void>; userChoice: Promise<unknown> };

let deferred: Prompt | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    if (!('prompt' in e) || typeof e.prompt !== 'function' || !('userChoice' in e) || !(e.userChoice instanceof Promise)) return;
    e.preventDefault();
    const prompt = e.prompt.bind(e);
    deferred = { prompt: async () => { await prompt(); }, userChoice: e.userChoice };
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
}

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true));

function useInstallPrompt() {
  const [ready, setReady] = useState(!!deferred);
  useEffect(() => {
    const fn = () => setReady(!!deferred);
    listeners.add(fn);
    fn();
    return () => { listeners.delete(fn); };
  }, []);
  const install = async () => {
    if (!deferred) return;
    await deferred.prompt();
    await deferred.userChoice.catch(() => null);
    deferred = null;
    notify();
  };
  return { ready, install, standalone: isStandalone() };
}

export function useOnline() {
  const [online, setOnline] = useState(typeof navigator === 'undefined' ? true : navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export function OfflineBanner({ t }: { t: T }) {
  const online = useOnline();
  if (online) return null;
  return (
    <div className="pg-offline-bar" role="status">
      <WifiOff size={15} strokeWidth={2} aria-hidden="true" />
      {t('pwa.offline')}
    </div>
  );
}

// First run only: says the data is seeded and resets, then stays out of the way.
// A prospect sent this link cold has to know what they are looking at.
export function DemoNotice({ t }: { t: T }) {
  const [hidden, setHidden] = useState(true);
  useEffect(() => {
    try { setHidden(localStorage.getItem('pg_demo_notice') === 'seen'); } catch { setHidden(false); }
  }, []);
  if (hidden) return null;
  return (
    <div className="pg-demo-note" role="note">
      <Info size={14} strokeWidth={2} aria-hidden="true" />
      <span>{t('demo.firstRun')}</span>
      <button type="button" onClick={() => {
        try { localStorage.setItem('pg_demo_notice', 'seen'); } catch { /* private mode */ }
        setHidden(true);
      }} aria-label={t('common.dismiss')}>
        <X size={14} strokeWidth={2.2} aria-hidden="true" />
      </button>
    </div>
  );
}

export function InstallRow({ t }: { t: T }) {
  const { ready, install, standalone } = useInstallPrompt();
  if (standalone) return null;
  return (
    <div className="pg-install-row">
      <Download size={14} strokeWidth={2} aria-hidden="true" />
      {ready ? <button type="button" onClick={() => void install()}>{t('pwa.install')}</button> : <span>{t('pwa.installInline')}</span>}
    </div>
  );
}

/* A new worker taking over reloads the page once, so a visitor holding an old
   build lands on the new one without clearing anything. If the takeover has not
   happened, the bar offers it as an explicit button. */
export function UpdateBar({ t }: { t: T }) {
  const [waiting, setWaiting] = useState(false);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    let reloaded = false;

    const onController = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', onController);

    const poll = () => {
      navigator.serviceWorker.getRegistration().then((reg) => {
        if (!reg) return;
        if (reg.waiting) setWaiting(true);
        reg.update().catch(() => {});
      }).catch(() => {});
    };
    const id = window.setInterval(poll, 15000);
    const onVisible = () => { if (document.visibilityState === 'visible') poll(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
      navigator.serviceWorker.removeEventListener('controllerchange', onController);
    };
  }, []);

  if (!waiting) return null;
  return (
    <div className="pg-update-bar" role="status">
      <span>{t('pwa.update')}</span>
      <button
        className="pg-btn pg-btn-sm"
        onClick={async () => {
          const reg = await navigator.serviceWorker.getRegistration();
          reg?.waiting?.postMessage({ type: 'skip-waiting' });
          window.setTimeout(() => window.location.reload(), 700);
        }}
      >
        {t('pwa.reload')}
      </button>
    </div>
  );
}
