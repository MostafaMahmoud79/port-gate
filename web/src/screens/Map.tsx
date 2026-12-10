import { useEffect, useMemo, useState } from 'react';
import { LocateFixed, RotateCw } from 'lucide-react';
import { api, Booking, Lang } from '../api';
import { bi, fmtTime } from '../i18n';
import { ErrorState, Skeleton, useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

/* The port is drawn as a schematic in SVG: no tile provider, no API key, and
   nothing on screen pretending to be live telemetry. Each truck's dot is
   derived from its booking status, so the flow (approach, marshalling,
   holding lane, quay, exit) is visible without inventing a GPS feed. The one
   real position is the signed-in user's own device, labelled as such. */

const W = 800;
const H = 540;

// Schematic reference point for gate 1, and the box the schematic covers, so a
// real device fix can be placed on the drawing.
const GATE_REF = { lat: 31.19, lon: 29.87 };
const BOUNDS = { latMin: 31.15, latMax: 31.23, lonMin: 29.825, lonMax: 29.93 };

type Zone = { x0: number; y0: number; w: number; h: number; cols: number };

const ZONES: Record<Booking['status'], Zone> = {
  expected: { x0: 70, y0: 468, w: 660, h: 20, cols: 12 },
  checked_in: { x0: 70, y0: 358, w: 280, h: 20, cols: 5 },
  exception: { x0: 440, y0: 358, w: 300, h: 20, cols: 5 },
  permitted: { x0: 90, y0: 150, w: 400, h: 20, cols: 8 },
  rejected: { x0: 430, y0: 506, w: 300, h: 20, cols: 6 }
};

const COLORS: Record<Booking['status'], string> = {
  expected: '#7c8b9c',
  checked_in: '#1b6fb3',
  permitted: '#1f8a5b',
  exception: '#c8811a',
  rejected: '#c0392b'
};

const ZONE_KEYS: Record<Booking['status'], string> = {
  expected: 'map.zone.road',
  checked_in: 'map.zone.yard',
  permitted: 'map.zone.quay',
  exception: 'map.zone.holding',
  rejected: 'map.zone.exit'
};

const METRES_PER_DEG = 111320;

function haversineKm(a: { lat: number; lon: number }, b: { lat: number; lon: number }) {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon) * Math.cos(rad((a.lat + b.lat) / 2));
  return Math.sqrt(dLat * dLat + dLon * dLon) * METRES_PER_DEG;
}

function place(bookings: Booking[]) {
  const seen: Record<string, number> = {};
  return bookings.map((b) => {
    const zone = ZONES[b.status] || ZONES.expected;
    const i = seen[b.status] = (seen[b.status] ?? -1) + 1;
    const rows = Math.max(1, Math.ceil((i + 1) / zone.cols));
    const row = Math.min(rows - 1, Math.floor(i / zone.cols));
    const col = i % zone.cols;
    const stepX = zone.cols > 1 ? zone.w / (zone.cols - 1) : 0;
    return { b, x: zone.x0 + col * stepX, y: zone.y0 + row * 18 };
  });
}

export default function MapScreen({ t, lang, tick }: { t: T; lang: Lang; tick: number }) {
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [at, setAt] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [picked, setPicked] = useState<string | null>(null);

  const [geo, setGeo] = useState<{ lat: number; lon: number; accuracy: number } | null>(null);
  const [geoState, setGeoState] = useState<'idle' | 'asking' | 'off' | 'denied'>('idle');
  const [geoNonce, setGeoNonce] = useState(0);

  useMeta({ title: t('map.title') + ' — ' + t('app.name'), description: t('map.sub') });

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError(false);
    (async () => {
      const first = await api.bookings({ pageSize: 50, page: 1 });
      let rows = first.bookings;
      let page = first.page || 1;
      // Read the rest of the day's bookings without trusting the page-size cap.
      while (page < first.totalPages && page < 6) {
        page += 1;
        const next = await api.bookings({ pageSize: 50, page });
        rows = rows.concat(next.bookings);
      }
      return rows;
    })()
      .then((rows) => {
        if (!alive) return;
        setBookings(rows);
        setAt(new Date().toISOString());
        setLoading(false);
      })
      .catch(() => { if (alive) { setError(true); setLoading(false); } });
    return () => { alive = false; };
  }, [tick, t, nonce]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) { setGeoState('off'); return; }
    let alive = true;
    setGeoState('asking');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!alive) return;
        setGeo({ lat: pos.coords.latitude, lon: pos.coords.longitude, accuracy: pos.coords.accuracy });
        setGeoState('idle');
      },
      () => { if (alive) setGeoState('denied'); },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 }
    );
    return () => { alive = false; };
  }, [geoNonce]);

  const points = useMemo(() => place(bookings), [bookings]);
  const selected = points.find((p) => p.b.id === picked) || null;

  const device = useMemo(() => {
    if (!geo) return null;
    const x = ((geo.lon - BOUNDS.lonMin) / (BOUNDS.lonMax - BOUNDS.lonMin)) * W;
    const y = ((BOUNDS.latMax - geo.lat) / (BOUNDS.latMax - BOUNDS.latMin)) * H;
    // A fix outside the drawing still gets shown, pinned to the nearest edge.
    return {
      x: Math.max(16, Math.min(W - 16, x)),
      y: Math.max(16, Math.min(H - 16, y)),
      offMap: x < 16 || x > W - 16 || y < 16 || y > H - 16,
      km: haversineKm(geo, GATE_REF)
    };
  }, [geo]);

  if (error) {
    return (
      <div className="pg-card">
        <div className="pg-card-body">
          <ErrorState message={t('common.error')} onRetry={() => setNonce((n) => n + 1)} retryLabel={t('common.retry')} />
        </div>
      </div>
    );
  }
  if (loading && bookings.length === 0) return <Skeleton rows={4} />;

  const dist = device ? (device.km < 1 ? Math.round(device.km * 1000) + ' ' + t('map.metre') : device.km.toFixed(1) + ' ' + t('map.km')) : '';

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('map.title')}</h1>
          <p className="pg-page-sub">{t('map.sub')} · {at ? fmtTime(at) : ''} · {t('common.tz')}</p>
        </div>
        <div className="pg-kpi" style={{ minWidth: 150 }}>
          <div className="pg-kpi-label">{t('map.onMap')}</div>
          <div className="pg-kpi-value">{bookings.length}</div>
        </div>
      </div>

      <div className="pg-map-grid">
        <div className="pg-card pg-map-card">
          <div className="pg-card-head">
            <h2 className="pg-card-title">{t('map.schematic')}</h2>
            <span className="pg-count">{t('map.simulated')}</span>
          </div>
          <div className="pg-map-canvas">
            <svg viewBox={'0 0 ' + W + ' ' + H} className="pg-map-svg" role="img" aria-label={t('map.schematic')}>
              <defs>
                <linearGradient id="pgSea" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#cfe3f4" />
                  <stop offset="100%" stopColor="#b7d5ee" />
                </linearGradient>
              </defs>

              {/* sea and quay */}
              <rect x="0" y="0" width={W} height="132" fill="url(#pgSea)" />
              {[22, 44, 66, 88, 110].map((y) => (
                <path key={y} d={'M0 ' + y + ' q 40 -7 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0 t 80 0'}
                  fill="none" stroke="#a8c9e6" strokeWidth="1.5" />
              ))}
              <text x="90" y="40" textAnchor="middle" className="pg-map-label">{t('map.sea')}</text>

              {/* ship at the berth */}
              <g>
                <path d="M600 96 L768 96 L748 126 L620 126 Z" fill="#33475c" />
                <rect x="612" y="76" width="34" height="18" fill="#8a9bb0" />
                <rect x="650" y="82" width="30" height="12" fill="#a3b3c6" />
                <rect x="684" y="76" width="26" height="18" fill="#8a9bb0" />
              </g>

              <rect x="0" y="132" width={W} height="22" fill="#d9dee5" />
              <line x1="0" y1="154" x2={W} y2="154" stroke="#b8c0ca" strokeWidth="2" />
              <text x="730" y="150" textAnchor="middle" className="pg-map-label">{t('map.quay')}</text>

              {/* container yard */}
              <rect x="40" y="196" width="470" height="104" rx="6" fill="#e8ecf1" stroke="#ccd4dd" />
              <text x="120" y="218" textAnchor="middle" className="pg-map-label">{t('map.yard')}</text>
              {Array.from({ length: 32 }).map((_, i) => (
                <rect
                  key={i}
                  x={54 + (i % 8) * 57}
                  y={224 + Math.floor(i / 8) * 18}
                  width="48"
                  height="13"
                  rx="2"
                  fill={['#b9c4d1', '#a9b7c7', '#c6d0dc', '#9fb0c2'][i % 4]}
                />
              ))}

              {/* admin building */}
              <rect x="560" y="196" width="200" height="86" rx="6" fill="#e8ecf1" stroke="#ccd4dd" />
              <rect x="580" y="212" width="160" height="22" rx="3" fill="#cfd8e2" />
              <rect x="580" y="244" width="160" height="22" rx="3" fill="#cfd8e2" />
              <text x="660" y="302" textAnchor="middle" className="pg-map-label">{t('map.admin')}</text>

              {/* marshalling area */}
              <rect x="40" y="316" width="330" height="86" rx="6" fill="#eef2f6" stroke="#d5dce4" strokeDasharray="5 4" />
              <text x="130" y="340" textAnchor="middle" className="pg-map-label">{t('map.marshalling')}</text>

              {/* holding lane */}
              <rect x="410" y="316" width="350" height="86" rx="6" fill="#fbf1e2" stroke="#ecd6b2" strokeDasharray="5 4" />
              <text x="580" y="340" textAnchor="middle" className="pg-map-label">{t('map.holding')}</text>

              {/* fence and gates */}
              <line x1="0" y1="414" x2={W} y2="414" stroke="#b8c0ca" strokeWidth="2" strokeDasharray="9 6" />
              {[{ x: 120, k: 'gate1' }, { x: 340, k: 'gate2' }, { x: 600, k: 'gate3' }].map((g) => (
                <g key={g.k}>
                  <rect x={g.x - 26} y="404" width="52" height="20" rx="3" fill="#0f2b46" />
                  <rect x={g.x - 46} y="428" width="92" height="24" rx="6" fill="#ffffff" opacity="0.94" />
                  <text x={g.x} y="447" className="pg-map-label pg-map-label-strong" textAnchor="middle">
                    {t('map.gate', { n: g.k.replace('gate', '') })}
                  </text>
                </g>
              ))}

              {/* access road */}
              <rect x="0" y="444" width={W} height="46" fill="#dfe3e8" />
              <line x1="0" y1="467" x2={W} y2="467" stroke="#f7f9fb" strokeWidth="2" strokeDasharray="16 12" />
              <text x="90" y="528" textAnchor="middle" className="pg-map-label">{t('map.road')}</text>
              <rect x="0" y="490" width={W} height="50" fill="#dfe3e8" />

              {/* truck dots, placed by status */}
              {points.map((p) => {
                const on = p.b.id === picked;
                const color = COLORS[p.b.status];
                return (
                  <g
                    key={p.b.id}
                    className="pg-map-pin"
                    transform={'translate(' + p.x + ' ' + p.y + ')'}
                    onClick={() => setPicked(p.b.id)}
                    role="button"
                    tabIndex={0}
                    aria-label={p.b.plate}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setPicked(p.b.id); }}
                  >
                    <circle r="17" fill="transparent" />
                    {on && <circle r="13" fill="none" stroke={color} strokeWidth="2" opacity="0.5" />}
                    <circle r="8" fill={color} stroke="#fff" strokeWidth="2" />
                    <path d="M-4 -2 h5 l3 3 h1 v3 h-9 z" fill="#fff" opacity="0.9" />
                    {on && (
                      <text y="-15" textAnchor="middle" className="pg-map-pin-label">{p.b.plate}</text>
                    )}
                  </g>
                );
              })}

              {/* the signed-in user's own device */}
              {device && (
                <g transform={'translate(' + device.x + ' ' + device.y + ')'} className="pg-map-me">
                  <circle r="16" fill="#1b6fb3" opacity="0.14" className="pg-map-pulse" />
                  <circle r="7" fill="#1b6fb3" stroke="#fff" strokeWidth="2.5" />
                  <text y="-16" textAnchor="middle" className="pg-map-pin-label">{t('map.you')}</text>
                </g>
              )}
            </svg>
          </div>

          <div className="pg-map-foot">
            <div className="pg-map-legend">
              {(['expected', 'checked_in', 'exception', 'permitted', 'rejected'] as Booking['status'][]).map((s) => (
                <span key={s} className="pg-map-key">
                  <i style={{ background: COLORS[s] }} />
                  {t('status.' + s)}
                </span>
              ))}
              <span className="pg-map-key">
                <i style={{ background: '#1b6fb3', borderRadius: '50%', boxShadow: '0 0 0 2px #cfe0ef' }} />
                {t('map.device')}
              </span>
            </div>
            <p className="pg-map-note">{t('map.note')}</p>
          </div>
        </div>

        <div className="pg-map-side">
          <div className="pg-card" style={{ margin: 0 }}>
            <div className="pg-card-head">
              <h2 className="pg-card-title">{t('map.deviceTitle')}</h2>
              <button className="pg-btn pg-btn-sm" onClick={() => setGeoNonce((n) => n + 1)}>
                <RotateCw className="pg-icon" size={14} strokeWidth={2} aria-hidden="true" />
                {t('map.refresh')}
              </button>
            </div>
            <div className="pg-card-body" style={{ paddingTop: 10 }}>
              {geoState === 'asking' && <p className="pg-map-geo">{t('map.locating')}</p>}
              {geoState === 'denied' && <p className="pg-map-geo pg-map-geo-warn">{t('map.denied')}</p>}
              {geoState === 'off' && <p className="pg-map-geo pg-map-geo-warn">{t('map.off')}</p>}
              {geo && (
                <ul className="pg-map-facts">
                  <li><span>{t('map.device')}</span><b>{geo.lat.toFixed(5)}, {geo.lon.toFixed(5)}</b></li>
                  <li><span>{t('map.toGate')}</span><b>{dist}</b></li>
                  <li><span>{t('map.accuracy')}</span><b>±{Math.round(geo.accuracy)} {t('map.metre')}</b></li>
                </ul>
              )}
              {device && device.offMap && <p className="pg-map-geo">{t('map.offMap')}</p>}
              {!geo && geoState === 'idle' && <p className="pg-map-geo">{t('map.locating')}</p>}
            </div>
          </div>

          {selected && (
            <div className="pg-card pg-map-picked" style={{ margin: 0 }}>
              <div className="pg-card-head">
                <h2 className="pg-card-title">{selected.b.plate}</h2>
                <span className="pg-badge" style={{ background: COLORS[selected.b.status], color: '#fff' }}>
                  {t('status.' + selected.b.status)}
                </span>
              </div>
              <div className="pg-card-body" style={{ paddingTop: 10 }}>
                <ul className="pg-map-facts">
                  <li><span>{t('col.company')}</span><b>{bi(selected.b.company, lang)}</b></li>
                  <li><span>{t('col.driver')}</span><b>{bi(selected.b.driver, lang)}</b></li>
                  <li><span>{t('col.container')}</span><b className="pg-mono">{selected.b.container}</b></li>
                  <li><span>{t('common.gate')}</span><b>{selected.b.gate}</b></li>
                  <li><span>{t('map.where')}</span><b>{t(ZONE_KEYS[selected.b.status])}</b></li>
                  <li><span>{t('col.arrival')}</span><b>{fmtTime(selected.b.expectedArrival)}</b></li>
                </ul>
              </div>
            </div>
          )}

          <div className="pg-card" style={{ margin: 0 }}>
            <div className="pg-card-head">
              <h2 className="pg-card-title">{t('map.list')}</h2>
              <span className="pg-count">{points.length}</span>
            </div>
            <div className="pg-card-body" style={{ paddingTop: 6 }}>
              {points.length === 0 ? (
                <p className="pg-map-geo">{t('map.empty')}</p>
              ) : (
                <ul className="pg-map-list">
                  {points.map((p) => (
                    <li key={p.b.id}>
                      <button
                        className={'pg-map-row' + (p.b.id === picked ? ' is-on' : '')}
                        onClick={() => setPicked(p.b.id)}
                        aria-pressed={p.b.id === picked}
                      >
                        <i style={{ background: COLORS[p.b.status] }} />
                        <span className="pg-map-row-plate pg-mono">{p.b.plate}</span>
                        <span className="pg-map-row-co">{bi(p.b.company, lang)}</span>
                        <span className="pg-map-row-zone">{t(ZONE_KEYS[p.b.status])}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          <p className="pg-map-hint">
            <LocateFixed size={14} strokeWidth={2} aria-hidden="true" /> {t('map.hint')}
          </p>
        </div>
      </div>
    </>
  );
}
