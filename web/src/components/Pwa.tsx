import { useEffect, useState } from 'react';
import { Download, WifiOff } from 'lucide-react';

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
    const choice: Promise<unknown> = e.userChoice;
    deferred = { prompt: async () => { await prompt(); }, userChoice: choice };
    notify();
  });
  window.addEventListener('appinstalled', () => { deferred = null; notify(); });
}

const DISMISS_KEY = 'pg_install_dismissed_at';
const THIRTY_DAYS = 30 * 24 * 3600 * 1000;

export const isStandalone = () =>
  typeof window !== 'undefined' &&
  (window.matchMedia('(display-mode: standalone)').matches ||
    ('standalone' in navigator && navigator.standalone === true));

export function installDismissed(): boolean {
  try {
    const at = Number(localStorage.getItem(DISMISS_KEY) || 0);
    return !!at && Date.now() - at < THIRTY_DAYS;
  } catch { return false; }
}

export function dismissInstall(): void {
  try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch { /* private mode */ }
}

// The steps a person actually has to follow, which depend on the device: iOS
// Safari has no install event at all and needs the share sheet, Android and
// desktop Chrome have their own menu entry.
export type InstallDevice = 'ios' | 'android' | 'desktop';
export function installDevice(): InstallDevice {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  const touchMac = /Macintosh/.test(ua) && navigator.maxTouchPoints > 1;
  if (/iPad|iPhone|iPod/.test(ua) || touchMac) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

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
  // Nothing to offer inside an installed window: the card does not render.
  if (standalone) return null;
  return (
    <div className="pg-card">
      <div className="pg-card-head">
        <h2 className="pg-card-title">{t('pwa.installTitle')}</h2>
      </div>
      <div className="pg-card-body" style={{ paddingTop: 10 }}>
        <p className="pg-install-body">{t('pwa.installBody')}</p>
        {ready ? (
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

/* The first-visit install prompt: one card, the steps for this device, a real
   install button when the browser offers one, and a dismissal that lasts thirty
   days. It never renders inside an installed window. */
export function InstallPrompt({ t }: { t: T }) {
  const { ready, install, standalone } = useInstallPrompt();
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    setMounted(true);
    setDismissed(installDismissed());
  }, []);

  if (!mounted || standalone || dismissed) return null;

  const device = installDevice();
  return (
    <aside className="pg-install-prompt" role="complementary" aria-labelledby="pg-install-title">
      <div className="pg-install-icon" aria-hidden>
        <Download size={18} strokeWidth={2} />
      </div>
      <div className="pg-install-text">
        <div className="pg-install-title" id="pg-install-title">{t('pwa.installTitle')}</div>
        <div className="pg-install-steps">{t('pwa.steps.' + device)}</div>
      </div>
      <div className="pg-install-actions">
        {ready && (
          <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={install}>
            {t('pwa.install')}
          </button>
        )}
        <button
          type="button"
          className="pg-btn pg-btn-sm"
          onClick={() => { dismissInstall(); setDismissed(true); }}
        >
          {t('pwa.later')}
        </button>
      </div>
    </aside>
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
