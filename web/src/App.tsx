import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Ellipsis } from 'lucide-react';
import { NAV_ICONS } from './components/icons';
import { api, User, Lang } from './api';
import { makeT } from './i18n';
import { Boot } from './boot';
import { ScreenActive, Skeleton, ToastProvider } from './components/ui';
import Notifications from './components/Notifications';
import NavMenu from './components/NavMenu';
import { Theme, initialTheme, toggleTheme } from './theme';
import { clearCache, purgeLegacyCache } from './cache';
import { DemoNotice, InstallRow, OfflineBanner, UpdateBar } from './components/Pwa';

import {
  Login, Bookings, CheckIn, Supervisor, Dashboard, Appointments, Queue, Docs, Pass, Status,
  Statement, Reports, NotFound, Customs, Profile, Import, GateMap, Audit, Registry, Weighbridge, Users, Book, AnalyticsScreen, Now, SCREEN_IMPORTS
} from './screens/registry';

type Route = 'book' | 'analytics' | 'bookings' | 'checkin' | 'exceptions' | 'reports' | 'dashboard' | 'appointments' | 'queue' | 'customs' | 'profile' | 'import' | 'map' | 'audit' | 'registry' | 'weighbridge' | 'users';

// Everything a role can reach, in menu order.
const NAV: Record<string, Route[]> = {
  carrier: ['book', 'profile'],
  guard: ['bookings', 'checkin', 'map', 'queue', 'appointments', 'registry', 'weighbridge', 'profile'],
  supervisor: ['exceptions', 'analytics', 'bookings', 'customs', 'import', 'map', 'queue', 'appointments', 'reports', 'audit', 'registry', 'weighbridge', 'profile'],
  manager: ['dashboard', 'analytics', 'bookings', 'customs', 'import', 'map', 'queue', 'appointments', 'reports', 'audit', 'registry', 'weighbridge', 'users', 'profile']
};

// The bar carries at most four destinations. Anything past four lives behind
// «المزيد», which opens the same drawer as the product mark.
const MAX_TABS = 4;

// A product's sections in menu order. Settings is pinned in the drawer, not a
// section of the bar.
const sectionsOf = (routes: Route[]): Route[] => routes.filter((r) => r !== 'profile');

// A tab label has to fit one line in a five-slot bar on a 320px phone, so the
// screens with a long name get a shorter one in the bar only. The drawer keeps
// the full name.
const TAB_LABEL: Partial<Record<Route, string>> = {
  bookings: 'nav.tab.bookings',
  checkin: 'nav.tab.checkin',
  dashboard: 'nav.tab.dashboard',
  analytics: 'nav.tab.analytics',
  customs: 'nav.tab.customs'
};

const ROUTE_PATH: Record<Route, string> = {
  book: '/book',
  analytics: '/analytics',
  bookings: '/bookings', checkin: '/checkin', exceptions: '/supervisor', reports: '/reports',
  dashboard: '/dashboard', appointments: '/appointments', queue: '/queue', customs: '/customs',
  profile: '/profile', import: '/import', map: '/map', audit: '/audit', registry: '/registry', weighbridge: '/weighbridge', users: '/users'
};

const PATH_ROUTE: Record<string, Route> = {
  book: 'book',
  analytics: 'analytics',
  bookings: 'bookings', checkin: 'checkin', exceptions: 'exceptions', supervisor: 'exceptions',
  reports: 'reports', dashboard: 'dashboard', appointments: 'appointments', queue: 'queue',
  customs: 'customs', profile: 'profile', import: 'import', map: 'map', audit: 'audit', registry: 'registry', weighbridge: 'weighbridge', users: 'users'
};

const APP_PATHS = ['/', '/login', '/book', '/analytics', '/bookings', '/checkin', '/dashboard', '/reports',
  '/supervisor', '/queue', '/appointments', '/docs', '/statement', '/customs', '/profile', '/import', '/map', '/audit', '/registry', '/weighbridge', '/users'];

const BootScreen = () => (
  <div className="pg-boot">
    <Skeleton rows={3} />
  </div>
);

const ScreenFallback = () => (
  <div className="pg-card">
    <div className="pg-card-body">
      <Skeleton rows={5} />
    </div>
  </div>
);

export default function App({ boot = null }: { boot?: Boot | null }) {
  const [lang, setLang] = useState<Lang>(() => {
    if (boot) return boot.lang;
    try { return localStorage.getItem('pg_lang') === 'en' ? 'en' : 'ar'; }
    catch { return 'ar'; }
  });
  const [user, setUser] = useState<User | null>(null);
  const [booting, setBooting] = useState(!boot);
  useEffect(purgeLegacyCache, []);
  const [route, setRoute] = useState<Route>(() => {
    if (boot) return 'bookings';
    if (typeof window === 'undefined') return 'bookings';
    const seg = window.location.pathname.replace(/^\/+|\/+$/g, '');
    return PATH_ROUTE[seg] ?? 'bookings';
  });
  const [checkinId, setCheckinId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [pending, setPending] = useState<number>(boot?.pending ?? 0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [theme, setThemeState] = useState<Theme>(() => (typeof document !== 'undefined' && document.documentElement.dataset.theme === 'dark' ? 'dark' : typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light' ? 'light' : initialTheme()));

  // A screen that has been opened stays mounted: coming back to it paints from
  // its own state, so the switch costs nothing and nothing is fetched twice.
  const [visited, setVisited] = useState<Route[]>([route]);
  const [ticks, setTicks] = useState<Record<string, number>>({});
  const seen = useRef<Set<string>>(new Set([route]));

  // Stable identity: screens list `t` in their effect deps, so a fresh
  // function each render would refetch on every parent render.
  const t = useMemo(() => makeT(lang), [lang]);
  const bump = useCallback(() => setTick((n) => n + 1), []);

  const go = useCallback((r: Route) => {
    setMenuOpen(false);
    setRoute(r);
    setVisited((v) => (v.includes(r) ? v : [...v, r]));
    if (r === 'checkin') setCheckinId(null);
    if (typeof window !== 'undefined') {
      const next = ROUTE_PATH[r];
      if (window.location.pathname !== next) window.history.pushState({ screen: r }, '', next);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  // Back and forward move between screens without a document load.
  useEffect(() => {
    const onPop = () => {
      const seg = window.location.pathname.replace(/^\/+|\/+$/g, '');
      const r = PATH_ROUTE[seg] ?? 'bookings';
      setRoute(r);
      setVisited((v) => (v.includes(r) ? v : [...v, r]));
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Stacked card rows on phones read their labels from the table head, so a
  // wide table never hides a column behind a horizontal scroll.
  useEffect(() => {
    let timer: number | undefined;
    const label = () => {
      document.querySelectorAll('table.pg-table, table.pg-stmt-table').forEach((tbl) => {
        const heads = Array.from(tbl.querySelectorAll('thead th')).map((th) => (th.textContent || '').trim());
        if (!heads.length) return;
        tbl.querySelectorAll('tbody tr').forEach((tr) => {
          Array.from(tr.querySelectorAll('td')).forEach((td, i) => {
            // Re-label on a language switch too, not only on first paint: the
            // head text is what the stacked card shows above each value.
            if (heads[i] && td.getAttribute('data-label') !== heads[i]) td.setAttribute('data-label', heads[i]);
          });
        });
      });
    };
    label();
    const obs = new MutationObserver(() => {
      window.clearTimeout(timer);
      timer = window.setTimeout(label, 50);
    });
    obs.observe(document.body, { childList: true, subtree: true });
    return () => { obs.disconnect(); window.clearTimeout(timer); };
  }, []);

  const changeLang = useCallback((next: Lang) => {
    document.documentElement.lang = next;
    document.documentElement.dir = next === 'ar' ? 'rtl' : 'ltr';
    setLang(next);
  }, []);

  // The language switch lives in the header, the sheet and every detail dialog;
  // the dialog dispatches this event so it does not need lang passed down.
  useEffect(() => {
    const onLang = (e: Event) => {
      const next = (e as CustomEvent).detail;
      if (next === 'ar' || next === 'en') changeLang(next);
    };
    window.addEventListener('pg:lang', onLang);
    return () => window.removeEventListener('pg:lang', onLang);
  }, [changeLang]);

  useEffect(() => {
    localStorage.setItem('pg_lang', lang);
    document.cookie = 'pg_lang=' + lang + '; path=/; max-age=31536000; samesite=lax';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    // Hydrated from the server render: the session is already known.
    if (boot) return;
    api.me()
      .then((r) => {
        setUser(r.user ?? null);
        if (!r.user) clearCache();
      })
      .catch(() => { setUser(null); clearCache(); })
      .finally(() => setBooting(false));
  }, [boot]);

  const routes = useMemo<Route[]>(() => NAV[user?.role ?? ''] ?? ['bookings'], [user]);
  const shown: Route = routes.includes(route) ? route : (routes[0] ?? 'bookings');

  useEffect(() => {
    setVisited((v) => (v.includes(shown) ? v : [...v, shown]));
  }, [shown]);

  // Coming back to a screen refreshes it in the background: the saved content
  // is already on screen, so the update lands without a skeleton.
  useEffect(() => {
    if (!user) return;
    if (!seen.current.has(shown)) { seen.current.add(shown); return; }
    const id = window.setTimeout(() => {
      setTicks((tk) => ({ ...tk, [shown]: (tk[shown] ?? 0) + 1 }));
    }, 250);
    return () => window.clearTimeout(id);
  }, [shown, user]);

  // Every other screen in the role's menu is fetched as code while the phone
  // is idle, so opening one never waits on a chunk.
  const role = user?.role;
  useEffect(() => {
    if (!role) return;
    const list = sectionsOf(NAV[role] ?? []);
    const run = () => list.forEach((r) => { SCREEN_IMPORTS[r]?.().catch(() => {}); });
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(run, { timeout: 2500 });
      return () => window.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(run, 1500);
    return () => window.clearTimeout(id);
  }, [role]);

  useEffect(() => {
    if (user?.role !== 'supervisor' && user?.role !== 'manager') return;
    api.exceptions().then((r) => setPending(r.count)).catch(() => setPending(0));
  }, [user, tick]);

  const afterLogin = (u: User) => {
    clearCache();
    setUser(u);
    const first = NAV[u.role]?.[0] ?? 'bookings';
    setVisited([first]);
    go(first);
    bump();
  };

  const logout = async () => {
    await api.logout().catch(() => {});
    clearCache();
    setUser(null);
    setCheckinId(null);
    setVisited(['bookings']);
    setRoute('bookings');
    if (typeof window !== 'undefined') window.history.pushState({}, '', '/login');
  };

  const path = typeof window === 'undefined'
    ? '/' + (boot?.route ?? '')
    : window.location.pathname.replace(/\/+$/, '') || '/';

  const body = (() => {
    if (path === '/docs') return <Docs t={t} lang={lang} setLang={setLang} />;

    const nowMatch = path.match(/^\/now\/([A-Za-z0-9_.-]+)$/);
    if (nowMatch?.[1]) return <Now t={t} lang={lang} token={nowMatch[1]} />;

    const publicMatch = path.match(/^\/(pass|status|statement)\/([^/]+)$/);
    if (publicMatch?.[2]) {
      const kind = publicMatch[1];
      const id = decodeURIComponent(publicMatch[2]);
      if (kind === 'pass') return <Pass t={t} lang={lang} setLang={setLang} token={id} />;
      if (kind === 'status') return <Status t={t} lang={lang} setLang={setLang} token={id} />;
      return <Statement t={t} lang={lang} setLang={setLang} refId={id} />;
    }

    if (!APP_PATHS.includes(path)) return <NotFound t={t} lang={lang} setLang={setLang} />;
    if (booting) return <BootScreen />;
    if (!user) return <Login t={t} lang={lang} setLang={setLang} onLogin={afterLogin} />;

    const openCheckin = (id: string) => { setCheckinId(id); go('checkin'); };

    const screen = (r: Route) => {
      const tk = ticks[r] ?? tick;
      switch (r) {
        case 'book':
          return <Book t={t} lang={lang} tick={tk} bump={bump} />;
        case 'bookings':
          return <Bookings t={t} lang={lang} user={user} tick={tk} bump={bump} onOpenCheckin={openCheckin} />;
        case 'checkin':
          return (
            <CheckIn
              t={t} lang={lang} tick={tk} bump={bump}
              bookingId={checkinId} onSelect={setCheckinId}
              onGoBookings={() => go('bookings')}
            />
          );
        case 'dashboard': return <Dashboard t={t} lang={lang} tick={tk} />;
        case 'analytics': return <AnalyticsScreen t={t} lang={lang} tick={tk} />;
        case 'appointments': return <Appointments t={t} lang={lang} tick={tk} bump={bump} />;
        case 'queue': return <Queue t={t} lang={lang} tick={tk} role={user.role} />;
        case 'exceptions': return <Supervisor t={t} lang={lang} tick={tk} bump={bump} />;
        case 'reports': return <Reports t={t} lang={lang} tick={tk} />;
        case 'customs': return <Customs t={t} lang={lang} tick={tk} bump={bump} />;
        case 'import':
          return <Import t={t} lang={lang} bump={bump} onGoBookings={() => go('bookings')} />;
        case 'map': return <GateMap t={t} lang={lang} tick={tk} />;
        case 'audit': return <Audit t={t} lang={lang} tick={tk} />;
        case 'registry': return <Registry t={t} lang={lang} tick={tk} />;
        case 'weighbridge': return <Weighbridge t={t} lang={lang} tick={tk} />;
        case 'users': return <Users t={t} lang={lang} tick={tk} />;
        case 'profile':
          return <Profile t={t} lang={lang} setLang={changeLang} user={user} theme={theme} onToggleTheme={() => setThemeState(toggleTheme(theme))} onSaved={(p) => setUser({ ...user, name: p.name })} />;
        default: return null;
      }
    };

    const sections = sectionsOf(routes);
    const tabs = sections.slice(0, MAX_TABS);
    // A bar with one destination is a 64px strip that navigates nowhere; the
    // header and the drawer already cover that role.
    const showBar = sections.length > 1;
    const hasMore = sections.length > MAX_TABS;
    // Inside a section that has no tab of its own, «المزيد» carries the state so
    // the bar is never blank of it.
    const moreActive = hasMore && !tabs.includes(shown);
    const menuItems = sections.map((r) => ({
      route: r as string,
      label: t('nav.' + r),
      badge: r === 'exceptions' ? pending : 0
    }));

    return (
      <div className={'pg-shell' + (showBar ? ' has-quick-tabs' : '')}>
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
                current={shown}
                onSelect={(r) => go(r as Route)}
                user={{ name: user.name[lang], role: t('role.' + user.role) }}
                onLogout={logout}
              />
              <span className="pg-header-title">{t('app.name')}</span>
            </div>
            <div className="pg-topbar-actions">
              {user.role !== 'carrier' && <Notifications t={t} lang={lang} onOpen={(r) => go(r as Route)} />}
            </div>
          </div>
        </header>
        <DemoNotice t={t} />
        <InstallRow t={t} />

        <main className="pg-main" id="main" tabIndex={-1}>
          <Suspense fallback={<ScreenFallback />}>
            {visited.filter((r) => routes.includes(r)).map((r) => (
              <ScreenActive.Provider key={r} value={shown === r}>
                <div className="pg-screen" hidden={shown !== r}>{screen(r)}</div>
              </ScreenActive.Provider>
            ))}
          </Suspense>
        </main>
        <footer className="pg-foot">{t('app.demoNote')} · {t('common.tz')}</footer>
        {showBar && <nav className="pg-quick-tabs" data-count={tabs.length + (hasMore ? 1 : 0)} aria-label={t('nav.quick')}>
          {tabs.map((r) => {
            const Icon = NAV_ICONS[r];
            const active = shown === r;
            return <button type="button" key={r} data-route={r} aria-current={active ? 'page' : undefined} onClick={() => go(r)}>
              {Icon && <Icon size={20} strokeWidth={active ? 2.2 : 1.7} aria-hidden="true" />}
              <span>{t(TAB_LABEL[r] ?? 'nav.' + r)}</span>
              {r === 'exceptions' && pending > 0 && <span className="pg-quick-count" aria-hidden="true">{pending}</span>}
            </button>;
          })}
          {hasMore && (
            <button
              type="button"
              className={'pg-quick-more' + (moreActive ? ' is-on' : '')}
              data-more="1"
              aria-haspopup="dialog"
              aria-expanded={menuOpen}
              aria-controls="pg-nav-menu"
              aria-current={moreActive ? 'true' : undefined}
              onClick={() => setMenuOpen(true)}
            >
              <Ellipsis size={20} strokeWidth={1.7} aria-hidden="true" />
              <span>{t('nav.more')}</span>
            </button>
          )}
        </nav>}
      </div>
    );
  })();

  return (
    <ToastProvider>
      <a className="pg-skip" href="#main">{t('a11y.skip')}</a>
      <Suspense fallback={<BootScreen />}>{body}</Suspense>
    </ToastProvider>
  );
}
