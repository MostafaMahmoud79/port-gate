import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { LogOut } from 'lucide-react';
import { NAV_ICONS } from './components/icons';
import { api, User, Lang } from './api';
import { makeT } from './i18n';
import { Boot } from './boot';
import { Skeleton, ToastProvider } from './components/ui';
import Notifications from './components/Notifications';

import { Login, Bookings, CheckIn, Supervisor, Dashboard, Appointments, Queue, Docs, Pass, Status, Statement, Reports, NotFound, Customs, Profile, Import, GateMap } from './screens/registry';
import { InstallButton, InstallCard, OfflineBanner } from './components/Pwa';

type Route = 'bookings' | 'checkin' | 'exceptions' | 'reports' | 'dashboard' | 'appointments' | 'queue' | 'customs' | 'profile' | 'import' | 'map';

const NAV: Record<string, Route[]> = {
  guard: ['bookings', 'map', 'queue', 'appointments', 'checkin', 'profile'],
  supervisor: ['customs', 'exceptions', 'bookings', 'import', 'map', 'queue', 'appointments', 'reports', 'profile'],
  manager: ['dashboard', 'customs', 'bookings', 'import', 'map', 'queue', 'appointments', 'reports', 'profile']
};

const APP_PATHS = ['/', '/login', '/bookings', '/checkin', '/dashboard', '/reports',
  '/supervisor', '/queue', '/appointments', '/docs', '/statement', '/customs', '/profile', '/import', '/map'];

const Boot = () => (
  <div className="pg-boot">
    <Skeleton rows={3} />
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
    // '/supervisor' is the address of the exceptions screen.
    const map: Record<string, Route> = {
      bookings: 'bookings', checkin: 'checkin', exceptions: 'exceptions', supervisor: 'exceptions',
      reports: 'reports', dashboard: 'dashboard', appointments: 'appointments', queue: 'queue', customs: 'customs',
      profile: 'profile', import: 'import', map: 'map'
    };
    return map[seg] ?? 'bookings';
  });
  const [checkinId, setCheckinId] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [pending, setPending] = useState(boot?.pending ?? 0);

  // Stable identity: screens list `t` in their effect deps, so a fresh
  // function each render would refetch on every parent render.
  const t = useMemo(() => makeT(lang), [lang]);
  const bump = useCallback(() => setTick((n) => n + 1), []);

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

  // A deep link into a screen the role cannot use sends them to their own first
  // screen instead of firing requests the server will refuse.
  useEffect(() => {
    if (!user) return;
    const allowed = NAV[user.role] || ['bookings'];
    if (!allowed.includes(route)) setRoute(allowed[0]);
  }, [user, route]);

  useEffect(() => {
    if (user?.role !== 'supervisor' && user?.role !== 'manager') return;
    api.exceptions().then((r) => setPending(r.count)).catch(() => setPending(0));
  }, [user, tick]);

  const afterLogin = (u: User) => {
    setUser(u);
    setRoute(u.role === 'supervisor' ? 'exceptions' : u.role === 'manager' ? 'dashboard' : 'bookings');
    bump();
  };

  const logout = async () => {
    await api.logout().catch(() => {});
    setUser(null);
    setCheckinId(null);
    setRoute('bookings');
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
    if (booting) return <Boot />;
    if (!user) return <Login t={t} lang={lang} setLang={setLang} onLogin={afterLogin} />;

    const routes = NAV[user.role] || ['bookings'];
    const shown = routes.includes(route) ? route : routes[0];
    const openCheckin = (id: string) => { setCheckinId(id); setRoute('checkin'); };

    return (
      <div className="pg-shell">
        <OfflineBanner t={t} />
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
              {routes.map((r) => (
                <button
                  key={r}
                  aria-current={route === r ? 'page' : undefined}
                  onClick={() => { setRoute(r); if (r === 'checkin') setCheckinId(null); }}
                >
                  {(() => {
                    const Icon = NAV_ICONS[r];
                    return Icon ? <Icon className="pg-icon" size={16} strokeWidth={1.9} aria-hidden="true" /> : null;
                  })()}
                  {t('nav.' + (r === 'exceptions' ? 'exceptions' : r))}
                  {r === 'exceptions' && pending > 0 && <span className="pg-nav-count">{pending}</span>}
                </button>
              ))}
            </nav>

            <div className="pg-topbar-side">
              <InstallButton t={t} />
              <Notifications
                t={t}
                lang={lang}
                onOpen={(r) => { setRoute(r as Route); if (r === 'checkin') setCheckinId(null); }}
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
          {shown === 'bookings' && (
            <Bookings t={t} lang={lang} user={user} tick={tick} bump={bump} onOpenCheckin={openCheckin} />
          )}
          {shown === 'checkin' && (
            <CheckIn
              t={t} lang={lang} tick={tick} bump={bump}
              bookingId={checkinId} onSelect={setCheckinId}
              onGoBookings={() => setRoute('bookings')}
            />
          )}
          {shown === 'dashboard' && <Dashboard t={t} lang={lang} tick={tick} />}
          {shown === 'appointments' && <Appointments t={t} lang={lang} tick={tick} bump={bump} />}
          {shown === 'queue' && <Queue t={t} lang={lang} tick={tick} />}
          {shown === 'exceptions' && <Supervisor t={t} lang={lang} tick={tick} bump={bump} />}
          {shown === 'reports' && <Reports t={t} lang={lang} tick={tick} />}
          {shown === 'customs' && <Customs t={t} lang={lang} tick={tick} bump={bump} />}
          {shown === 'import' && (
            <Import t={t} lang={lang} bump={bump} onGoBookings={() => setRoute('bookings')} />
          )}
          {shown === 'map' && <GateMap t={t} lang={lang} tick={tick} />}
          {shown === 'profile' && (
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
          )}
        </main>
        <footer className="pg-foot">{t('app.demoNote')}</footer>
      </div>
    );
  })();

  return (
    <ToastProvider>
      <a className="pg-skip" href="#main">{t('a11y.skip')}</a>
      <Suspense fallback={<Boot />}>{body}</Suspense>
    </ToastProvider>
  );
}
