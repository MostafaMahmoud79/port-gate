import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Ellipsis, Moon, Sun } from 'lucide-react';
import { api, type Lang, type Profile, type User } from './api';
import { makeT } from './i18n';
import { ScreenActive, Skeleton, ToastProvider, useAsync, useMeta } from './components/ui';
import Notifications from './components/Notifications';
import NavMenu from './components/NavMenu';
import { Section } from './components/bits';
import { NAV_ICONS } from './components/icons';
import type { Boot } from './boot';
import { Theme, initialTheme, toggleTheme } from './theme';
import { DemoNotice, InstallRow, OfflineBanner, UpdateBar } from './components/Pwa';
import { fmtDate, fmtDateTime, fmtMoney } from './i18n';

import Login from './screens/Login';
import Dashboard from './screens/Dashboard';
import Containers from './screens/Containers';
import ContainerDetail from './screens/ContainerDetail';
import Vessels from './screens/Vessels';
import VesselDetail from './screens/VesselDetail';
import Gate from './screens/Gate';
import Yard from './screens/Yard';
import MapScreen from './screens/MapScreen';
import People from './screens/People';
import { Warehouses, WarehouseFile } from './screens/Warehouses';
import Reports from './screens/Reports';
import Money from './screens/Money';
import ImportManifest from './screens/ImportManifest';
import Audit from './screens/Audit';
import Settings from './screens/Settings';
import ContainerCard from './screens/ContainerCard';
import InvoiceView from './screens/InvoiceView';
import InvoiceDetail from './screens/InvoiceDetail';
import Shift from './screens/Shift';
import Repairs from './screens/Repairs';
import Portal from './screens/Portal';
import Attention from './screens/Attention';
import Plan from './screens/Plan';

type T = (k: string, v?: Record<string, string | number>) => string;
type Route = 'dashboard' | 'map' | 'containers' | 'yard' | 'gate' | 'vessels' | 'warehouses' | 'people' | 'money' | 'reports' | 'import' | 'audit' | 'settings';

const NAV: Record<string, Route[]> = {
  manager: ['dashboard', 'map', 'containers', 'gate', 'yard', 'vessels', 'warehouses', 'people', 'money', 'reports', 'import', 'audit'],
  supervisor: ['dashboard', 'map', 'containers', 'gate', 'vessels', 'warehouses', 'reports', 'import', 'audit'],
  clerk: ['map', 'containers', 'gate', 'yard', 'vessels', 'warehouses', 'import'],
  accountant: ['dashboard', 'map', 'containers', 'vessels', 'warehouses', 'money', 'reports', 'audit']
};

const ROUTE_PATH: Record<Route, string> = {
  dashboard: '/dashboard',
  map: '/map',
  containers: '/containers',
  yard: '/yard',
  gate: '/gate',
  vessels: '/vessels',
  warehouses: '/warehouses',
  people: '/people',
  money: '/money',
  reports: '/reports',
  import: '/import',
  audit: '/audit',
  settings: '/settings'
};

const MAX_TABS = 4;
const TAB_LABEL: Partial<Record<Route, string>> = { containers: 'nav.tab.containers' };

const BootScreen = () => (
  <div className="pg-boot"><Skeleton rows={3} /></div>
);

export default function App({ boot = null }: { boot?: Boot | null }) {
  const [lang, setLang] = useState<Lang>(() => {
    if (boot) return boot.lang;
    try { return localStorage.getItem('pg_lang') === 'en' ? 'en' : 'ar'; }
    catch { return 'ar'; }
  });
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(!boot);
  const [path, setPath] = useState<string>(() => (typeof window === 'undefined' ? '/' : window.location.pathname));
  const [tick, setTick] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setThemeState] = useState<Theme>(() => (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : initialTheme()));

  const t = useMemo(() => makeT(lang), [lang]);
  const bump = useCallback(() => setTick((n) => n + 1), []);

  const navigate = useCallback((to: string) => {
    setMenuOpen(false);
    if (typeof window !== 'undefined' && window.location.pathname !== to) {
      window.history.pushState({}, '', to);
    }
    setPath(to);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  // Stacked card rows on phones read their labels from the table head, so a
  // wide table never hides a column behind a horizontal scroll.
  useEffect(() => {
    let timer: number | undefined;
    const label = () => {
      document.querySelectorAll('table.pg-table').forEach((tbl) => {
        const heads = Array.from(tbl.querySelectorAll('thead th')).map((th) => (th.textContent || '').trim());
        if (!heads.length) return;
        tbl.querySelectorAll('tbody tr').forEach((tr) => {
          Array.from(tr.querySelectorAll('td')).forEach((td, i) => {
            if (heads[i] && td.getAttribute('data-label') !== heads[i]) td.setAttribute('data-label', heads[i]);
          });
        });
      });
    };
    label();
    const obs = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(label, 60);
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => { obs.disconnect(); window.clearTimeout(timer); };
  }, []);

  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    localStorage.setItem('pg_lang', lang);
    document.cookie = 'pg_lang=' + lang + '; path=/; max-age=31536000; samesite=lax';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    if (boot) return;
    api.me()
      .then((r) => setUser(r.user))
      .catch(() => setUser(null))
      .finally(() => setBooting(false));
  }, [boot]);

  const changeLang = useCallback((next: Lang) => setLang(next), []);

  /* ----- public pages: a container's QR card and a printable invoice ----- */
  const cardMatch = path.match(/^\/c\/(.+)$/);
  if (cardMatch?.[1]) {
    return (
      <ToastProvider>
        <ContainerCard t={t} lang={lang} token={decodeURIComponent(cardMatch[1])} />
      </ToastProvider>
    );
  }

  if (booting) return <BootScreen />;

  if (!user) {
    return (
      <ToastProvider>
        <a className="pg-skip" href="#main">تخطَّ إلى المحتوى</a>
        <Login t={t} lang={lang} setLang={changeLang} onLogin={(u) => { setUser(u); navigate(ROUTE_PATH[(NAV[u.role]?.[0] ?? 'dashboard')]); }} />
      </ToastProvider>
    );
  }

  const routes = NAV[user.role] ?? ['containers'];
  const invoiceMatch = path.match(/^\/invoice\/(.+)$/);
  const moneyMatch = path.match(/^\/money\/(.+)$/);
  const containerMatch = path.match(/^\/containers\/(.+)$/);
  const vesselMatch = path.match(/^\/vessels\/(.+)$/);
  const warehouseMatch = path.match(/^\/warehouses\/(.+)$/);

  const logout = async () => {
    await api.logout().catch(() => undefined);
    setUser(null);
    navigate('/login');
  };

  const openContainer = (id: string) => navigate('/containers/' + encodeURIComponent(id));
  const openVessel = (id: string) => navigate('/vessels/' + encodeURIComponent(id));
  const openInvoice = (id: string) => navigate('/invoice/' + encodeURIComponent(id));
  const openMoneyInvoice = (id: string) => navigate('/money/' + encodeURIComponent(id));
  const canWrite = user.role !== 'accountant';

  const seg = path.replace(/^\/+|\/+$/g, '');
  const shiftPath = seg === 'shift';
  const repairsPath = seg === 'repairs';
  const portalPath = seg === 'portal';
  const attentionPath = seg === 'alerts';
  const planPath = seg === 'plan';
  const current: Route = (Object.keys(ROUTE_PATH) as Route[]).find((r) => ROUTE_PATH[r] === '/' + seg) ?? routes[0] ?? 'containers';
  const inSection = !containerMatch && !vesselMatch && !invoiceMatch && !moneyMatch && !shiftPath && !repairsPath && !portalPath && !attentionPath && !planPath && !warehouseMatch && routes.includes(current);

  const screen = (() => {
    if (shiftPath) {
      return <Shift t={t} lang={lang} tick={tick} canWrite={canWrite} onBack={() => navigate('/money')} />;
    }
    if (planPath) {
      return <Plan t={t} lang={lang} tick={tick} canWrite={canWrite} onBack={() => navigate('/yard')} onPlaced={bump} />;
    }
    if (attentionPath) {
      return (
        <Attention
          t={t} lang={lang} tick={tick} onBack={() => navigate('/dashboard')}
          onOpen={(target) => {
            if (target.kind === 'container') navigate('/containers/' + encodeURIComponent(target.id));
            else if (target.kind === 'invoice') navigate('/money/' + encodeURIComponent(target.id));
            else if (target.kind === 'repair') navigate('/repairs');
            else navigate('/shift');
          }}
        />
      );
    }
    if (portalPath) {
      return <Portal t={t} lang={lang} tick={tick} onBack={() => navigate('/money')} onOpenContainer={openContainer} />;
    }
    if (repairsPath) {
      return <Repairs t={t} lang={lang} tick={tick} canWrite={canWrite} onBack={() => navigate('/money')} onOpenInvoice={openMoneyInvoice} />;
    }
    if (moneyMatch?.[1]) {
      return (
        <InvoiceDetail
          t={t} lang={lang} id={decodeURIComponent(moneyMatch[1])} tick={tick}
          canWrite={canWrite} onBack={() => navigate('/money')} onOpenContainer={openContainer}
        />
      );
    }
    if (invoiceMatch?.[1]) {
      return <InvoiceView t={t} lang={lang} id={decodeURIComponent(invoiceMatch[1])} onBack={() => navigate('/containers')} />;
    }
    if (containerMatch?.[1]) {
      return (
        <ContainerDetail
          t={t} lang={lang} id={decodeURIComponent(containerMatch[1])} tick={tick} bump={bump}
          canWrite={canWrite} onBack={() => navigate('/containers')} onOpenInvoice={openInvoice}
          onOpenRepairs={() => navigate('/repairs')}
        />
      );
    }
    if (warehouseMatch?.[1]) {
      return (
        <WarehouseFile
          t={t} lang={lang} id={decodeURIComponent(warehouseMatch[1])} tick={tick}
          canWrite={canWrite} onBack={() => navigate('/warehouses')}
        />
      );
    }
    if (vesselMatch?.[1]) {
      return (
        <VesselDetail
          t={t} lang={lang} id={decodeURIComponent(vesselMatch[1])} tick={tick} canWrite={canWrite}
          onBack={() => navigate('/vessels')} onOpenContainer={openContainer}
        />
      );
    }
    switch (current) {
      case 'dashboard': return <Dashboard t={t} lang={lang} tick={tick} onOpen={openContainer} onOpenAttention={() => navigate('/alerts')} />;
      case 'map':
        return (
          <MapScreen
            t={t} lang={lang} tick={tick}
            onOpenContainer={openContainer}
            onOpenVessel={openVessel}
            onOpenBlock={(block) => navigate('/yard?block=' + block)}
          />
        );
      case 'containers': return <Containers t={t} lang={lang} tick={tick} onOpen={openContainer} />;
      case 'yard': return <Yard t={t} lang={lang} tick={tick} onOpen={openContainer} />;
      case 'gate': return <Gate t={t} lang={lang} tick={tick} onOpenInvoice={openInvoice} onOpenContainer={openContainer} />;
      case 'vessels': return <Vessels t={t} lang={lang} tick={tick} onOpen={openVessel} canWrite={canWrite} />;
      case 'warehouses':
        return <Warehouses t={t} lang={lang} tick={tick} canEdit={user.role === 'manager'} onOpen={(id) => navigate('/warehouses/' + encodeURIComponent(id))} />;
      case 'people': return <People t={t} lang={lang} tick={tick} canEdit={user.role === 'manager'} />;
      case 'money': return <Money t={t} lang={lang} tick={tick} onOpenContainer={openContainer} onOpenInvoice={openMoneyInvoice} onOpenShift={() => navigate('/shift')} onOpenRepairs={() => navigate('/repairs')} onOpenPortal={() => navigate('/portal')} />;
      case 'reports': return <Reports t={t} lang={lang} tick={tick} onOpen={openContainer} />;
      case 'import': return <ImportManifest t={t} lang={lang} onDone={(id) => { bump(); openVessel(id); }} />;
      case 'audit': return <Audit t={t} lang={lang} tick={tick} />;
      case 'settings':
        return (
          <Settings
            t={t} lang={lang} setLang={changeLang} theme={theme} tick={tick} user={user}
            onToggleTheme={() => setThemeState(toggleTheme(theme))}
            onSaved={(p: Profile) => setUser({ ...user, name: p.name })}
          />
        );
      default: return <Containers t={t} lang={lang} tick={tick} onOpen={openContainer} />;
    }
  })();

  const tabs = routes.slice(0, MAX_TABS);
  const hasMore = routes.length > MAX_TABS;
  const moreActive = hasMore && !tabs.includes(current);
  const menuItems = routes.map((r) => ({ route: r, label: t('nav.' + r), badge: 0 }));

  return (
    <ToastProvider>
      <a className="pg-skip" href="#main">تخطَّ إلى المحتوى</a>
      <div className={'pg-shell' + (routes.length > 1 ? ' has-quick-tabs' : '')}>
        <OfflineBanner t={t} />
        <UpdateBar t={t} />
        <header className="pg-topbar">
          <div className="pg-topbar-inner">
            <div className="pg-header-start">
              <NavMenu
                t={t}
                open={menuOpen}
                onOpenChange={setMenuOpen}
                items={menuItems.slice(0, MAX_TABS)}
                more={menuItems.slice(MAX_TABS)}
                current={inSection ? current : ''}
                onSelect={(r) => navigate(ROUTE_PATH[r as Route] ?? '/containers')}
                user={{ name: user.name[lang], role: t('role.' + user.role) }}
                onLogout={logout}
              />
              <span className="pg-header-title">{t('app.name')}</span>
            </div>
            <div className="pg-topbar-actions">
              <button
                type="button"
                className="pg-icon-btn"
                aria-label={theme === 'dark' ? t('common.themeLight') : t('common.themeDark')}
                title={theme === 'dark' ? t('common.themeLight') : t('common.themeDark')}
                onClick={() => setThemeState(toggleTheme(theme))}
              >
                {theme === 'dark' ? <Sun size={18} strokeWidth={1.8} aria-hidden /> : <Moon size={18} strokeWidth={1.8} aria-hidden />}
              </button>
              <Notifications t={t} lang={lang} onNavigate={navigate} />
            </div>
          </div>
        </header>
        <DemoNotice t={t} />
        <InstallRow t={t} />

        <main className="pg-main" id="main" tabIndex={-1}>
          <Suspense fallback={<div className="pg-card"><div className="pg-card-body"><Skeleton rows={4} /></div></div>}>
            <ScreenActive.Provider value>
              {screen}
            </ScreenActive.Provider>
          </Suspense>
        </main>
        <footer className="pg-foot">{t('app.demoNote')} · بتوقيت القاهرة</footer>
        {routes.length > 1 && (
          <nav className="pg-quick-tabs" data-count={tabs.length + (hasMore ? 1 : 0)} aria-label={t('nav.quick')}>
            {tabs.map((r) => {
              const Icon = NAV_ICONS[r];
              const active = inSection && current === r;
              return (
                <button type="button" key={r} data-route={r} aria-current={active ? 'page' : undefined} onClick={() => navigate(ROUTE_PATH[r])}>
                  {Icon ? <Icon size={20} strokeWidth={active ? 2.2 : 1.7} aria-hidden="true" /> : null}
                  <span>{t(TAB_LABEL[r] ?? 'nav.' + r)}</span>
                </button>
              );
            })}
            {hasMore && (
              <button
                type="button"
                className={'pg-quick-more' + (moreActive ? ' is-on' : '')}
                aria-haspopup="dialog"
                aria-expanded={menuOpen}
                onClick={() => setMenuOpen(true)}
              >
                <Ellipsis size={20} strokeWidth={1.7} aria-hidden="true" />
                <span>{t('nav.more')}</span>
              </button>
            )}
          </nav>
        )}
      </div>
    </ToastProvider>
  );
}
