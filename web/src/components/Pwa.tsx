import { useEffect, useState } from 'react';
import { Download, WifiOff } from 'lucide-react';

type T = (k: string, v?: Record<string, string | number>) => string;

/* Install and offline state for the PWA. The install prompt event arrives once,
   usually before any screen mounts, so it is caught at module load and screens
   subscribe to it rather than racing it. */

type Prompt = { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

let deferred: Prompt | null = null;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e: Event) => {
    e.preventDefault();
    deferred = e as unknown as Prompt;
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
}

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    (navigator as unknown as { standalone?: boolean }).standalone === true);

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

export function InstallButton({ t }: { t: T }) {
  const { ready, install, standalone } = useInstallPrompt();
  if (standalone || !ready) return null;
  return (
    <button className="pg-btn pg-btn-sm pg-install-btn" onClick={install} title={t('pwa.install')} aria-label={t('pwa.install')}>
      <Download className="pg-icon" size={15} strokeWidth={2} aria-hidden="true" />
      <span className="pg-install-label">{t('pwa.install')}</span>
    </button>
  );
}

export function InstallCard({ t }: { t: T }) {
  const { ready, install, standalone } = useInstallPrompt();
  return (
    <div className="pg-card">
      <div className="pg-card-head">
        <h2 className="pg-card-title">{t('pwa.installTitle')}</h2>
        {standalone && <span className="pg-count">{t('pwa.installed')}</span>}
      </div>
      <div className="pg-card-body" style={{ paddingTop: 10 }}>
        <p className="pg-install-body">{t('pwa.installBody')}</p>
        {standalone ? (
          <p className="pg-install-hint">{t('pwa.installed')}</p>
        ) : ready ? (
          <button className="pg-btn pg-btn-primary" onClick={install}>
            <Download className="pg-icon" size={16} strokeWidth={2} aria-hidden="true" />
            {t('pwa.install')}
          </button>
        ) : (
          <p className="pg-install-hint">{t('pwa.installHint')}</p>
        )}
      </div>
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
