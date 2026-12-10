import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LogOut } from 'lucide-react';
import { NAV_ICONS } from './components/icons';
import { api, User, Lang } from './api';
import { makeT } from './i18n';
import { Boot } from './boot';
import { ScreenActive, Skeleton, ToastProvider } from './components/ui';
import Notifications from './components/Notifications';
import NavMenu from './components/NavMenu';
import { InstallButton, InstallCard, OfflineBanner, UpdateBar } from './components/Pwa';

import {
  Login, Bookings, CheckIn, Supervisor, Dashboard, Appointments, Queue, Docs, Pass, Status,
  Statement, Reports, NotFound, Customs, Profile, Import, GateMap, SCREEN_IMPORTS
} from './screens/registry';

type Route = 'bookings' | 'checkin' | 'exceptions' | 'reports' | 'dashboard' | 'appointments' | 'queue' | 'customs' | 'profile' | 'import' | 'map';

// Everything a role can reach, in menu order.
const NAV: Record<string, Route[]> = {
  guard: ['bookings', 'checkin', 'map', 'queue', 'appointments', 'profile'],
  supervisor: ['exceptions', 'bookings', 'customs', 'import', 'map', 'queue', 'appointments', 'reports', 'profile'],
  manager: ['dashboard', 'bookings', 'customs', 'import', 'map', 'queue', 'appointments', 'reports', 'profile']
};

// The two or three screens worth a permanent tab; the rest live in the menu.
const PRIMARY: Record<string, Route[]> = {
  guard: ['bookings', 'checkin'],
  supervisor: ['exceptions', 'bookings', 'customs'],
  manager: ['dashboard', 'bookings', 'customs']
};

const ROUTE_PATH: Record<Route, string> = {
  bookings: '/bookings', checkin: '/checkin', exceptions: '/supervisor', reports: '/reports',
  dashboard: '/dashboard', appointments: '/appointments', queue: '/queue', customs: '/customs',
  profile: '/profile', import: '/import', map: '/map'
};

const PATH_ROUTE: Record<string, Route> = {
  bookings: 'bookings', checkin: 'checkin', exceptions: 'exceptions', supervisor: 'exceptions',
  reports: 'reports', dashboard: 'dashboard', appointments: 'appointments', queue: 'queue',
  customs: 'customs', profile: 'profile', import: 'import', map: 'map'
};

const APP_PATHS = ['/', '/login', '/bookings', '/checkin', '/dashboard', '/reports',
  '/supervisor', '/queue', '/appointments', '/docs', '/statement', '/customs', '/profile', '/import', '/map'];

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
  const [lang, setLang] = useState<Lang>(() =>
    boot?.lang || (typeof localStorage !== 'undefined' && (localStorage.getItem('pg_lang') as Lang)) || 'ar');
  const [user, setUser] = useState<User | null>((boot?.user as User) ?? null);
  const [booting, setBooting] = useState(!boot);
  const [route, setRoute] = useState<Route>(() => {
    if (boot?.route) return boot.route as Route;
    if (typeof window === 'undefined') return 'bookings';
    const seg = window.location.pathname.replace(/^\/+|\/+$/g, '');
    return PATH_ROUTE[seg] ?? 'bookings';
  });
  const [checkinId, setCheckinId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [pending, setPending] = useState(boot?.pending ?? 0);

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
            if (heads[i] && !td.getAttribute('data-label')) td.setAttribute('data-label', heads[i]);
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

  useEffect(() => {
    localStorage.setItem('pg_lang', lang);
    document.cookie = 'pg_lang=' + lang + '; path=/; max-age=31536000; samesite=lax';
    document.documentElement.lang = lang;
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
  }, [lang]);

  useEffect(() => {
    // Hydrated from the server render: the session is already known.
    if (boot) return;
    api.me().then((r) => setUser(r.user ?? null)).catch(() => setUser(null)).finally(() => setBooting(false));
  }, [boot]);

  const routes = useMemo(() => (user ? NAV[user.role] || ['bookings'] : ['bookings'] as Route[]), [user]);
  const shown: Route = routes.includes(route) ? route : routes[0];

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
    const list = (NAV[role] || []).filter((r) => SCREEN_IMPORTS[r]);
    const run = () => list.forEach((r) => SCREEN_IMPORTS[r]().catch(() => {}));
    const w = window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(run, { timeout: 2500 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(run, 1500);
    return () => window.clearTimeout(id);
  }, [role]);

  useEffect(() => {
    if (user?.role !== 'supervisor' && user?.role !== 'manager') return;
    api.exceptions().then((r) => setPending(r.count)).catch(() => setPending(0));
  }, [user, tick]);

  const afterLogin = (u: User) => {
    setUser(u);
    const first = (NAV[u.role] || ['bookings'])[0];
    setVisited([first]);
    go(first);
    bump();
  };

  const logout = async () => {
    await api.logout().catch(() => {});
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

    const publicMatch = path.match(/^\/(pass|status|statement)\/([^/]+)$/);
    if (publicMatch) {
      const kind = publicMatch[1];
      const id = decodeURIComponent(publicMatch[2]);
      if (kind === 'pass') return <Pass t={t} lang={lang} setLang={setLang} token={id} />;
      if (kind === 'status') return <Status t={t} lang={lang} setLang={setLang} token={id} />;
      return <Statement t={t} lang={lang} setLang={setLang} refId={id} />;
    }

    if (!APP_PATHS.includes(path)) return <NotFound t={t} lang={lang} setLang={setLang} />;
    if (booting) return <BootScreen />;
    if (!user) return <Login t={t} lang={lang} setLang={setLang} onLogin={afterLogin} />;

    const primary = (PRIMARY[user.role] || routes).filter((r) => routes.includes(r));
    const openCheckin = (id: string) => { setCheckinId(id); go('checkin'); };

    const screen = (r: Route) => {
      const tk = ticks[r] ?? tick;
      switch (r) {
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
        case 'appointments': return <Appointments t={t} lang={lang} tick={tk} bump={bump} />;
        case 'queue': return <Queue t={t} lang={lang} tick={tk} />;
        case 'exceptions': return <Supervisor t={t} lang={lang} tick={tk} bump={bump} />;
        case 'reports': return <Reports t={t} lang={lang} tick={tk} />;
        case 'customs': return <Customs t={t} lang={lang} tick={tk} bump={bump} />;
        case 'import':
          return <Import t={t} lang={lang} bump={bump} onGoBookings={() => go('bookings')} />;
        case 'map': return <GateMap t={t} lang={lang} tick={tk} />;
        case 'profile':
          return (
            <>
              <Profile
                t={t}
                lang={lang}
                setLang={setLang}
                user={user}
                onSaved={(p) => { setUser({ ...user, name: p.name }); }}
              />
              <InstallCard t={t} />
            </>
          );
        default: return null;
      }
    };

    const menuItems = routes.map((r) => ({
      route: r as string,
      label: t('nav.' + r),
      badge: r === 'exceptions' ? pending : 0
    }));

    return (
      <div className="pg-shell">
        <OfflineBanner t={t} />
        <UpdateBar t={t} />
        <header className="pg-topbar">
          <div className="pg-topbar-inner">
            <div className="pg-brand">
              <img className="pg-mark" src="/icon.svg" alt="" width={36} height={36} />
              <div className="pg-brand-text">
                <span className="pg-brand-name">{t('app.name')}</span>
                <span className="pg-brand-sub">{t('app.sub')}</span>
              </div>
            </div>

            <nav className="pg-nav" aria-label={t('nav.label')}>
              {primary.map((r) => {
                const Icon = NAV_ICONS[r];
                return (
                  <button
                    key={r}
                    aria-current={shown === r ? 'page' : undefined}
                    onClick={() => go(r)}
                  >
                    {Icon ? <Icon className="pg-icon" size={16} strokeWidth={1.9} aria-hidden="true" /> : null}
                    {t('nav.' + r)}
                    {r === 'exceptions' && pending > 0 && <span className="pg-nav-count">{pending}</span>}
                  </button>
                );
              })}
            </nav>

            <div className="pg-topbar-side">
              <InstallButton t={t} />
              <NavMenu t={t} items={menuItems} current={shown} onSelect={(r) => go(r as Route)} />
              <Notifications
                t={t}
                lang={lang}
                onOpen={(r) => go(r as Route)}
              />
              <div className="pg-lang" role="group" aria-label={t('lang.label')}>
                <button aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
                <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
              </div>
              <div className="pg-user">
                <div className="pg-avatar pg-avatar-sm" aria-hidden>
                  {(user as any).avatar ? <img src={(user as any).avatar} alt="" /> : <span>{user.name[lang].slice(0, 1)}</span>}
                </div>
                <div className="pg-user-name">{user.name[lang]}</div>
                <div className="pg-user-role">{t('role.' + user.role)}</div>
              </div>
              <button className="pg-btn pg-btn-sm" onClick={logout}>
                <LogOut className="pg-icon pg-flip-rtl" size={15} strokeWidth={2} aria-hidden="true" />
                {t('nav.logout')}
              </button>
            </div>
          </div>
        </header>

        <main className="pg-main" id="main" tabIndex={-1}>
          <Suspense fallback={<ScreenFallback />}>
            {visited.map((r) => (
              <ScreenActive.Provider key={r} value={shown === r}>
                <div className="pg-screen" hidden={shown !== r}>{screen(r)}</div>
              </ScreenActive.Provider>
            ))}
          </Suspense>
        </main>
        <footer className="pg-foot">{t('app.demoNote')} · {t('common.tz')}</footer>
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
