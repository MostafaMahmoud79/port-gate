import { useEffect, useRef, useState } from 'react';
import { api, type Lang, type YardMap as MapData } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Section } from '../components/bits';

type T = (k: string, v?: Record<string, string | number>) => string;

const VIEW = { w: 360, h: 636 };
// the sea is 168 tall: room for a ship's card and its distance chip above or
// below it, without either landing on the other ship
const SEA_H = 168;
const SHIFT = 36;
// the quay strip, where the ships at berth are drawn: cards stay above it
const BERTH_TOP = 126;
const BERTH_X = [64, 180, 296];
const LANE_Y = [186, 214, 242];
const BLOCK_Y = [286, 356, 426, 496];

/** One inbound ship's place on the drawing, and where its labels go. */
type Inbound = MapData['inbound'][number];

const CARD_H = 21;
const CHIP_H = 12;

/** Rough width of a label at a given size: enough to size a box around the text
 *  without measuring it, and never wider than the drawing. */
const textW = (text: string, size: number) => Math.min(VIEW.w - 12, Math.max(24, text.length * size * 0.62));

/** Where each ship at sea sits, and where its two boxes go: one card holding the
 *  name and the flag it flies, and the distance in its own chip under it. Boxes
 *  are placed so no two print over each other and none sits on a track. */
const placeInbound = (list: Inbound[], t: T, lang: Lang) => {
  const stackH = CARD_H + 4 + CHIP_H;
  const placed: Array<{ x: number; y: number; w: number; h: number }> = [];
  return list.map((v, i) => {
    const berthIndex = ['B1', 'B2', 'B3'].indexOf(v.berth);
    const tx = BERTH_X[berthIndex >= 0 ? berthIndex : i % BERTH_X.length] ?? 180;
    // each ship comes in on its own lane, so two approaches never draw on top of
    // one another
    const lane = i % 3;
    // each approach starts on its own lane, far enough apart that two ships and
    // their cards never land on the same patch of sea
    const sx = Math.max(30, Math.min(VIEW.w - 30, 40 + lane * 78));
    const sy = 14 + lane * 24;
    const maxNm = Math.max(320, v.distanceNm || 320);
    const f = Math.max(0, Math.min(1, (v.distanceNm || 0) / maxNm));
    const px = sx + (tx - sx) * (1 - f);
    const py = sy + (BERTH_TOP + 18 - sy) * (1 - f);
    const hours = v.speedKn > 0 ? v.distanceNm / v.speedKn : 0;
    // a ship days out is counted in days, not in hundreds of hours
    const group = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
    const left = hours >= 48
      ? Math.round(hours / 24) + ' ' + t('map.days')
      : hours >= 1 ? Math.round(hours) + ' ' + t('map.hours') : Math.round(hours * 60) + ' ' + t('map.minutes');
    const distText = v.distanceNm > 0 ? group(v.distanceNm) + ' ' + t('map.nm') + ' · ' + left : t('map.arriving');
    const flagText = v.originCountry[lang] + ' · ' + v.origin[lang];
    const cardW = Math.max(58, textW(v.name, 8.2), textW(flagText, 6.6) + 14) + 10;
    const chipW = Math.max(52, textW(distText, 7)) + 12;
    // the card sits beside the ship, not on it: to its right when the sea has
    // room, to its left when it does not, and the chip lines up under it
    const beside = px + 16;
    const cardX = beside + cardW <= VIEW.w - 3 ? beside : Math.max(3, Math.min(VIEW.w - 3 - cardW, px - 16 - cardW));
    const chipX = cardX;
    const x = cardX;
    const w = Math.max(cardW, chipW);
    // above the ship when the sea has room for the pair, below it when it does not
    let top = py - 18 - stackH >= 2 ? py - 18 - stackH : py + 18;
    top = Math.max(2, Math.min(BERTH_TOP - stackH, top));
    // search outwards from where the ship would like its labels: down first,
    // then up, so a second ship's card never lands on the first one's
    const fits = (cand: number) => cand >= 2 && cand + stackH <= BERTH_TOP
      && !placed.some((p) => !(p.y + p.h + 2 <= cand || cand + stackH + 2 <= p.y) && !(p.x + p.w + 2 <= x || x + w + 2 <= p.x));
    const home = top;
    for (let step = 1; step <= 26; step += 1) {
      if (fits(top)) break;
      const down = home + step * 6;
      const up = home - step * 6;
      if (fits(down)) { top = down; break; }
      if (fits(up)) { top = up; break; }
      top = down;
    }
    top = Math.max(2, Math.min(BERTH_TOP - stackH, top));
    placed.push({ x, y: top, w, h: stackH });
    return { v, tx, sx, sy, px, py, distText, flagText, cardW, cardX, chipW, chipX, cardY: top, chipY: top + CARD_H + 4 };
  });
};

/** The yard drawn as one picture: the sea, the quay and its berths with the
 *  ships lying at them, the lanes with the trucks that are moving, and the
 *  blocks with the boxes standing in them. Everything on it comes from the
 *  same records the screens read, and everything on it opens its record. */
export default function DrawnYard({ t, lang, tick = 0, seed, hideHead, onOpenContainer, onOpenVessel, onOpenBlock }: {
  t: T;
  lang: Lang;
  tick?: number;
  seed?: MapData;
  hideHead?: boolean;
  onOpenContainer: (id: string) => void;
  onOpenVessel: (id: string) => void;
  onOpenBlock: (block: string) => void;
}) {
  const { data, error, loading, reload } = useAsync<MapData>(() => (seed ? Promise.resolve(seed) : api.map()), [tick, seed]);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [picked, setPicked] = useState<string>('');
  const frame = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; ox: number; oy: number } | null>(null);
  const pinch = useRef<{ distance: number; zoom: number } | null>(null);

  useMeta({ title: t('map.title') + ' — ' + t('app.name'), description: t('map.sub') });

  // Panning and zooming are clamped so the drawing can never be lost off-screen.
  const clamp = (next: { x: number; y: number }, scale: number) => {
    const max = 160 * scale;
    return { x: Math.max(-max, Math.min(max, next.x)), y: Math.max(-max, Math.min(max, next.y)) };
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as Element).closest('[data-pick]')) return;
    drag.current = { x: e.clientX, y: e.clientY, ox: offset.x, oy: offset.y };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current) return;
    const dx = e.clientX - drag.current.x;
    const dy = e.clientY - drag.current.y;
    setOffset(clamp({ x: drag.current.ox + dx, y: drag.current.oy + dy }, zoom));
  };

  const onPointerUp = () => { drag.current = null; pinch.current = null; };

  const onTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 2) return;
    const [a, b] = [e.touches[0], e.touches[1]];
    if (!a || !b) return;
    const distance = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    if (!pinch.current) { pinch.current = { distance, zoom }; return; }
    const next = Math.max(1, Math.min(3, (pinch.current.zoom * distance) / pinch.current.distance));
    setZoom(Number(next.toFixed(2)));
  };

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const active = data.berths.filter((b) => b.vessel).length;
  const scale = zoom;
  const inbound = placeInbound(data.inbound ?? [], t, lang);

  return (
    <>
      {!hideHead && (
        <div className="pg-page-head">
          <div>
            <h1 className="pg-page-title">{t('map.title')}</h1>
            <p className="pg-page-sub">{t('map.sub')}</p>
          </div>
          <div className="pg-map-zoom" role="group" aria-label={t('map.zoom')}>
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))} aria-label={t('map.zoomIn')}>+</button>
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => setZoom((z) => Math.max(1, Number((z - 0.25).toFixed(2))))} aria-label={t('map.zoomOut')}>−</button>
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => { setZoom(1); setOffset({ x: 0, y: 0 }); }}>{t('map.reset')}</button>
          </div>
        </div>
      )}

      <Section title={t('map.scene')} sub={t('map.hint')}>
        <div
          className="pg-map-frame"
          ref={frame}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onTouchMove={onTouchMove}
          onWheel={(e) => {
            if (!e.ctrlKey) return;
            e.preventDefault();
            setZoom((z) => Math.max(1, Math.min(3, Number((z - e.deltaY / 400).toFixed(2)))));
          }}
        >
          <svg
            viewBox={'0 0 ' + VIEW.w + ' ' + VIEW.h}
            role="img"
            aria-label={t('map.title')}
            className="pg-map-svg"
            style={{ transform: 'translate(' + offset.x + 'px,' + offset.y + 'px) scale(' + scale + ')' }}
          >
            <defs>
              <linearGradient id="sea" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#0e4c78" />
                <stop offset="100%" stopColor="#1d6f9c" />
              </linearGradient>
              <linearGradient id="quay" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#cfd6de" />
                <stop offset="100%" stopColor="#aab4bf" />
              </linearGradient>
            </defs>

            {/* the sea */}
            <rect x="0" y="0" width={VIEW.w} height={SEA_H} fill="url(#sea)" />
            {[16, 34, 52].map((y, i) => (
              <path key={y} d={'M0 ' + (y + 60) + ' q 18 -6 36 0 t 36 0 t 36 0 t 36 0 t 36 0 t 36 0 t 36 0 t 36 0 t 36 0'}
                fill="none" stroke="#8fc4e0" strokeOpacity={0.35 - i * 0.07} strokeWidth="1.4" />
            ))}

            <g transform={'translate(0 ' + SHIFT + ')'}>
            {/* the quay, with each berth named and the ship lying at it */}
            <rect x="0" y="132" width={VIEW.w} height="38" fill="url(#quay)" />
            <line x1="0" y1="132" x2={VIEW.w} y2="132" stroke="#8b98a6" strokeWidth="1.5" />
            {BERTH_X.map((x, i) => {
              const slot = data.berths[i];
              return (
                <g key={x}>
                  <text x={x} y="146" textAnchor="middle" fontSize="9" fill="#31414f" className="pg-map-label">B{i + 1}</text>
                  <text x={x} y="161" textAnchor="middle" fontSize="6" fill="#4a5b6b" className="pg-map-label">
                    {slot && slot.vessel ? slot.vessel.name.slice(0, 9) : '·'}
                  </text>
                </g>
              );
            })}

            {/* ships at their berth */}
            {data.berths.map((slot, i) => {
              const x = BERTH_X[i] ?? 64;
              if (!slot.vessel) {
                return (
                  <g key={slot.berth}>
                    <rect x={x - 44} y="112" width="88" height="18" rx="4" fill="none" stroke="#9fb2c2" strokeDasharray="3 3" />
                    <text x={x} y="124" textAnchor="middle" fontSize="7.5" fill="#dbe8f2">{t('map.freeBerth')}</text>
                  </g>
                );
              }
              const working = slot.vessel.status === 'working';
              return (
                <g key={slot.berth} data-pick="vessel" className="pg-map-hit" role="button" tabIndex={0}
                  onClick={() => onOpenVessel(slot.vessel ? slot.vessel.id : '')}
                  onKeyDown={(e) => { if (e.key === 'Enter' && slot.vessel) onOpenVessel(slot.vessel.id); }}>
                  {/* hull */}
                  <path d={'M' + (x - 46) + ' 118 l 6 14 h 80 l 6 -14 z'} fill={working ? '#2f6f9e' : '#41607a'} />
                  <rect x={x - 40} y="100" width="80" height="18" rx="3" fill={working ? '#3c86b8' : '#54748c'} />
                  {[0, 1, 2, 3].map((k) => (
                    <rect key={k} x={x - 36 + k * 19} y="103" width="13" height="6" rx="1" fill="#d9e7f1" fillOpacity="0.85" />
                  ))}
                  {[0, 1, 2, 3, 4, 5].map((k) => (
                    <rect key={'c' + k} x={x - 34 + k * 12} y="93" width="8" height="6" rx="1" fill="#e8c96a" fillOpacity="0.9" />
                  ))}
                  {working && (
                    <g>
                      <line x1={x + 26} y1="93" x2={x + 26} y2="70" stroke="#f0d27a" strokeWidth="2" />
                      <line x1={x + 26} y1="70" x2={x - 4} y2="70" stroke="#f0d27a" strokeWidth="2" />
                      <rect x={x - 8} y="70" width="4" height="10" fill="#f0d27a" />
                    </g>
                  )}
                </g>
              );
            })}

            {/* the lanes, with a truck per move that is happening */}
            {LANE_Y.map((y, i) => (
              <g key={y}>
                <rect x="0" y={y} width={VIEW.w} height="16" fill="#e6ebf1" />
                <line x1="0" y1={y + 8} x2={VIEW.w} y2={y + 8} stroke="#c6d0da" strokeDasharray="7 6" strokeWidth="1" />
                {data.lanes.filter((lane) => lane.lane === i).map((lane) => {
                  const tx = 24 + lane.progress * (VIEW.w - 60);
                  return (
                    <g key={lane.id} data-pick="truck" className="pg-map-hit" role="button" tabIndex={0}
                      onClick={() => onOpenContainer(lane.containerId)}
                      onKeyDown={(e) => { if (e.key === 'Enter') onOpenContainer(lane.containerId); }}>
                      {/* a terminal tractor with a box on its back */}
                      <rect x={tx} y={y + 2} width="20" height="7" rx="1.5" fill="#b5651d" />
                      <rect x={tx + 20} y={y + 4} width="7" height="5" rx="1" fill="#3f4b57" />
                      <circle cx={tx + 5} cy={y + 11} r="1.8" fill="#2c3540" />
                      <circle cx={tx + 16} cy={y + 11} r="1.8" fill="#2c3540" />
                      <title>{lane.number + ' · ' + t('move.' + lane.kind) + ' · ' + lane.staffName[lang]}</title>
                    </g>
                  );
                })}
              </g>
            ))}

            {/* the blocks, drawn as stacks */}
            {data.blocks.map((block, bi) => {
              const y = BLOCK_Y[bi] ?? 290;
              const fill = Math.max(0, Math.min(1, block.used / block.slots));
              return (
                <g key={block.block} data-pick="block" className="pg-map-hit" role="button" tabIndex={0}
                  onClick={() => onOpenBlock(block.block)}
                  onKeyDown={(e) => { if (e.key === 'Enter') onOpenBlock(block.block); }}>
                  <rect x="12" y={y} width="336" height="62" rx="6" fill="#f4f7fa" stroke="#cfd8e2" />
                  {/* Latin letters and digits only: a bidi-neutral label keeps
                      its order inside the right-to-left page. */}
                  <text x="24" y={y + 15} fontSize="9.5" fill="#31414f" className="pg-map-label" direction="ltr">
                    {'Block ' + block.block}
                  </text>
                  <text x="336" y={y + 15} textAnchor="end" fontSize="8" fill="#5c6c7b" direction="ltr">
                    {block.used + '/' + block.slots + ' · ' + block.percent + '%'}
                  </text>
                  {/* occupancy strip, filled from the start of the row */}
                  <rect x="24" y={y + 21} width="312" height="4" rx="2" fill="#dde4ec" />
                  <rect x={24 + (1 - fill) * 312} y={y + 21} width={312 * fill} height="4" rx="2" fill="#0b5fa5" />
                  {/* boxes: one small rectangle per tier for the first rows */}
                  {block.containers.slice(0, 24).map((c, i) => {
                    const col = i % 8;
                    const tier = Math.floor(i / 8);
                    return (
                      <g key={c.id}>
                        <rect
                          x={24 + col * 20}
                          y={y + 54 - tier * 7}
                          width="17"
                          height="5"
                          rx="1"
                          fill={c.damaged ? '#b02a1d' : c.dg ? '#a35a05' : c.size === 40 ? '#12724a' : '#0b5fa5'}
                          fillOpacity="0.9"
                        />
                        <title>{c.number + ' · ' + c.size + 'ft · ' + (c.daysLeft < 0 ? t('containers.over', { n: Math.abs(c.daysLeft) }) : t('containers.left', { n: c.daysLeft }))}</title>
                      </g>
                    );
                  })}
                </g>
              );
            })}

            {/* the compass */}
            <g transform="translate(320 34)">
              <circle r="17" fill="#0b3a66" fillOpacity="0.85" stroke="#eaf3fa" strokeWidth="1" />
              <path d="M0 -11 L4 2 L0 -1 L-4 2 Z" fill="#f0d27a" />
              <text x="0" y="12" textAnchor="middle" fontSize="7" fill="#eaf3fa">N</text>
            </g>
            </g>
            {/* ships still at sea: where each one is, which way it is coming, and
                how much is left. The feed is simulated and the drawing says so. */}
            {inbound.map((d) => (
              <g key={d.v.id} data-pick="vessel" className="pg-map-hit" role="button" tabIndex={0}
                onClick={() => onOpenVessel(d.v.id)}
                onKeyDown={(e) => { if (e.key === 'Enter') onOpenVessel(d.v.id); }}>
                {/* the track it is following, and the ring it will arrive at */}
                <path d={'M' + d.sx + ' ' + d.sy + ' Q ' + (d.sx + (d.tx - d.sx) * 0.35) + ' ' + (d.sy + 44) + ' ' + d.tx + ' ' + (BERTH_TOP + 18)}
                  fill="none" stroke="#8fd0ef" strokeOpacity="0.55" strokeWidth="1.3" strokeDasharray="4 4" />
                <circle cx={d.tx} cy={BERTH_TOP + 18} r="13" fill="none" stroke="#8fd0ef" strokeOpacity="0.5" strokeDasharray="2 3" />
                {/* the ship, turned to the bearing it is steering */}
                <g transform={'translate(' + d.px.toFixed(1) + ' ' + d.py.toFixed(1) + ') rotate(' + (d.v.headingDeg - 90) + ')'}>
                  <path d="M-9 0 L-4 -4 L7 -4 L11 0 L7 4 L-4 4 Z" fill="#eaf4fb" stroke="#2f6f9e" strokeWidth="1" />
                  <rect x="-3" y="-2.4" width="6" height="4.8" rx="1" fill="#2f6f9e" />
                  <line x1="11" y1="0" x2="17" y2="0" stroke="#eaf4fb" strokeWidth="1.6" />
                </g>
              </g>
            ))}

            {/* the labels, drawn after every ship so nothing covers them: the name
                and the flag in one card, the distance in a chip of its own */}
            {inbound.map((d) => (
              <g key={'label-' + d.v.id} data-pick="vessel" className="pg-map-hit" role="button" tabIndex={0}
                onClick={() => onOpenVessel(d.v.id)}
                onKeyDown={(e) => { if (e.key === 'Enter') onOpenVessel(d.v.id); }}>
                <rect x={d.cardX} y={d.cardY} width={d.cardW} height={CARD_H} rx="5" fill="#072a43" fillOpacity="0.9" stroke="#8fd0ef" strokeOpacity="0.38" />
                <text x={d.cardX + d.cardW / 2} y={d.cardY + 9.8} textAnchor="middle" fontSize="8.2" fontWeight="600" fill="#eaf4fb" className="pg-map-label">{d.v.name}</text>
                <text x={d.cardX + d.cardW / 2} y={d.cardY + 17.8} textAnchor="middle" fontSize="6.6" fill="#cfe6f6" className="pg-map-label" direction="rtl">{d.flagText}</text>
                <rect x={d.chipX} y={d.chipY} width={d.chipW} height={CHIP_H} rx="6" fill="#0b3a66" fillOpacity="0.94" stroke="#8fd0ef" strokeOpacity="0.42" />
                <text x={d.chipX + d.chipW / 2} y={d.chipY + 8.3} textAnchor="middle" fontSize="7" fill="#d8ecfa" className="pg-map-label" direction="rtl">{d.distText}</text>
              </g>
            ))}

          </svg>
        </div>
        <p className="pg-hint">{t('map.picked', { n: String(active) })}</p>
        {inbound.length > 0 && <p className="pg-hint">{t('map.inboundNote')}</p>}
        {picked && <p className="pg-hint">{picked}</p>}
      </Section>

      <Section title={t('map.legend')}>
        <ul className="pg-map-legend">
          <li><i className="pg-map-key pg-map-key-ship" /> {t('map.legendShip')}</li>
          <li><i className="pg-map-key pg-map-key-40" /> {t('map.legend40')}</li>
          <li><i className="pg-map-key pg-map-key-20" /> {t('map.legend20')}</li>
          <li><i className="pg-map-key pg-map-key-dg" /> {t('containers.dg')}</li>
          <li><i className="pg-map-key pg-map-key-bad" /> {t('containers.damaged')}</li>
          <li><i className="pg-map-key pg-map-key-truck" /> {t('map.legendTruck')}</li>
        </ul>
      </Section>
    </>
  );
}
