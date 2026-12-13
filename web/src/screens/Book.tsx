import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ApiError, Booking, Lang } from '../api';
import { bi, fmtDate, fmtNum, fmtTime, latinDigits } from '../i18n';
import { ErrorState, Skeleton, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';

type T = (k: string, v?: Record<string, string | number>) => string;

type ServiceState = { booked: number; capacity: number; available: number; state: 'open' | 'full' | 'past' };
type Slot = {
  gate: string; from: string; to: string; hour: number; minute: number;
  capacity: number; booked: number; available: number; state: 'open' | 'full' | 'past';
  services: Record<string, ServiceState>;
};
type GateDay = { gate: string; slots: Slot[]; open: number; capacity: number; services: { key: string; capacity: number; open: number }[] };
type SlotsDay = {
  date: string; dates: string[]; gates: GateDay[]; slotMinutes: number; capacity: number;
  services: { key: string; ar: string; en: string }[];
  openFrom: number; openTo: number; cargo: { key: string; ar: string; en: string }[]; generatedAt: string;
};

const EMPTY = { plate: '', container: '', driverName: '', driverId: '', driverPhone: '', weightKg: '', cargo: 'containers', company: '' };
const DEFAULT_SERVICE = 'import';

export default function Book({ t, lang, tick, bump }: { t: T; lang: Lang; tick: number; bump: () => void }) {
  const [day, setDay] = useState<SlotsDay | null>(null);
  const [date, setDate] = useState('');
  const [gate, setGate] = useState('G1');
  const [service, setService] = useState(DEFAULT_SERVICE);
  const [picked, setPicked] = useState<Slot | null>(null);
  const [form, setForm] = useState({ ...EMPTY });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [errorField, setErrorField] = useState('');
  const [done, setDone] = useState<Booking | null>(null);
  const [mine, setMine] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [link, setLink] = useState('');
  const toast = useToast();

  useMeta({ title: t('book.title') + ' — ' + t('app.name'), description: t('book.sub') });

  const loadSlots = useCallback((nextDate?: string) => {
    setLoading(true);
    setLoadError(false);
    api.carrierSlots(nextDate)
      .then((r) => {
        setDay(r);
        setDate(r.date);
        setGate((g) => (r.gates.some((x) => x.gate === g) ? g : (r.gates[0]?.gate ?? '')));
      })
      .catch(() => setLoadError(true))
      .finally(() => setLoading(false));
  }, []);

  const loadMine = useCallback(() => {
    api.carrierBookings().then((r) => setMine(r.bookings)).catch(() => setMine([]));
  }, []);

  useEffect(() => { loadSlots(); }, [loadSlots]);
  useEffect(() => { loadMine(); }, [loadMine, tick]);

  const gateDay = useMemo(() => day?.gates.find((g) => g.gate === gate) ?? null, [day, gate]);

  // Two slots per hour, laid out as one row per hour so the grid reads like a
  // shift sheet instead of 32 loose buttons.
  const rows = useMemo(() => {
    if (!gateDay) return [] as { hour: number; slots: Slot[] }[];
    const byHour = new Map<number, Slot[]>();
    for (const s of gateDay.slots) {
      if (!byHour.has(s.hour)) byHour.set(s.hour, []);
      byHour.get(s.hour)!.push(s);
    }
    return [...byHour.entries()].map(([hour, list]) => ({ hour, slots: list }));
  }, [gateDay]);

  const serviceOnGate = useMemo(
    () => (gateDay?.services || []).some((x) => x.key === service),
    [gateDay, service]
  );
  const serviceState = useCallback((s: Slot): ServiceState | null => s.services?.[service] ?? null, [service]);
  const firstOpen = useMemo(
    () => gateDay?.slots.find((s) => s.services?.[service]?.state === 'open') ?? null,
    [gateDay, service]
  );

  const pick = (slot: Slot) => {
    if (slot.services?.[service]?.state !== 'open') return;
    setPicked(slot);
    setDone(null);
    setError('');
    setErrorField('');
  };

  const submit = async () => {
    if (!picked || !day) return;
    setBusy(true);
    setError('');
    setErrorField('');
    try {
      const r = await api.carrierBook({
        date: day.date,
        gate: picked.gate,
        from: picked.from,
        plate: form.plate.trim(),
        container: form.container.trim().toUpperCase(),
        driverName: form.driverName.trim(),
        driverId: form.driverId.replace(/\D/g, ''),
        driverPhone: form.driverPhone.trim(),
        weightKg: Number(form.weightKg),
        cargo: form.cargo,
        service,
        ...(form.company.trim() ? { company: form.company.trim() } : {})
      });
      setConfirm(false);
      setDone(r.booking);
      setPicked(null);
      setForm({ ...EMPTY });
      toast.push(t('book.done'));
      loadSlots(day.date);
      loadMine();
      bump();
    } catch (e) {
      setConfirm(false);
      setError(t('book.err.' + (e instanceof ApiError ? e.code : 'request_failed')));
      setErrorField(e instanceof ApiError ? (e.field ?? '') : '');
    } finally {
      setBusy(false);
    }
  };

  const formOk = form.plate.trim() !== '' && form.container.trim() !== '' &&
    form.driverName.trim().length >= 3 && form.driverId.replace(/\D/g, '').length === 14 &&
    form.driverPhone.replace(/\D/g, '').length >= 10 &&
    Number(form.weightKg) >= 1000;

  if (loading && !day) return <Skeleton rows={6} />;
  if (loadError && !day) {
    return (
      <div className="pg-card"><div className="pg-card-body">
        <ErrorState message={t('common.error')} onRetry={() => loadSlots(date || undefined)} retryLabel={t('common.retry')} />
      </div></div>
    );
  }
  if (!day) return null;

  const today = day.dates[0];
  const isToday = day.date === today;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('book.title')}</h1>
          <p className="pg-page-sub">{t('book.sub')}</p>
        </div>
        <div className="pg-actions" style={{ margin: 0 }}>
          <button className="pg-btn pg-btn-sm" onClick={async () => {
            try {
              const r = await api.queueLink();
              setLink(window.location.origin + r.url);
              setLinkOpen(true);
            } catch { toast.push(t('common.error'), 'error'); }
          }}>{t('queue.share')}</button>
          <button className="pg-btn pg-btn-sm" onClick={() => { loadSlots(day.date); loadMine(); }}>{t('common.refresh')}</button>
        </div>
      </div>

      {done && (
        <div className="pg-card pg-book-done">
          <div className="pg-card-body">
            <div className="pg-done-badge" aria-hidden>✓</div>
            <div>
              <h2 className="pg-card-title">{t('book.doneTitle')}</h2>
              <p className="pg-page-sub" style={{ margin: '2px 0 10px' }}>{t('book.doneSub')}</p>
              <div className="pg-facts">
                <div className="pg-fact">
                  <div className="pg-fact-label">{t('col.ref')}</div>
                  <div className="pg-fact-value pg-mono">{done.ref}</div>
                </div>
                <div className="pg-fact">
                  <div className="pg-fact-label">{t('book.slot')}</div>
                  <div className="pg-fact-value pg-num">{fmtDate(done.expectedArrival, lang)} · {fmtTime(done.expectedArrival, lang)}</div>
                </div>
                <div className="pg-fact">
                  <div className="pg-fact-label">{t('common.gate')}</div>
                  <div className="pg-fact-value pg-mono">{done.gate}</div>
                </div>
                <div className="pg-fact">
                  <div className="pg-fact-label">{t('checkin.container')}</div>
                  <div className="pg-fact-value pg-mono" dir="ltr">{done.container}</div>
                </div>
              </div>
              <div className="pg-actions" style={{ marginTop: 14 }}>
                <a className="pg-btn pg-btn-primary" href={done.passUrl} target="_blank" rel="noreferrer">{t('book.openPass')}</a>
                <button className="pg-btn" onClick={() => setDone(null)}>{t('book.another')}</button>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="pg-card">
        <div className="pg-card-head pg-book-head">
          <div className="pg-field" style={{ margin: 0, minWidth: 190 }}>
            <label className="pg-label" htmlFor="book-date">{t('book.date')}</label>
            <select id="book-date" className="pg-input" value={date} onChange={(e) => { setPicked(null); loadSlots(e.target.value); }}>
              {day.dates.map((d) => (
                <option key={d} value={d}>
                  {fmtDate(d + 'T12:00:00', lang)}{d === today ? ' · ' + t('book.today') : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="pg-tabs pg-book-gates" role="tablist" aria-label={t('book.gate')}>
            {day.gates.map((g) => (
              <button
                key={g.gate}
                type="button"
                role="tab"
                aria-selected={gate === g.gate}
                className="pg-tab"
                onClick={() => { setGate(g.gate); setPicked(null); }}
              >
                {g.gate}
                <span className="pg-tab-count">{g.open}</span>
              </button>
            ))}
          </div>
        </div>
        <div className="pg-card-body">
          <div className="pg-book-services" role="group" aria-label={t('book.service')}>
            <span className="pg-book-services-label">{t('book.service')}</span>
            {day.services.map((sv) => {
              const onGate = (gateDay?.services || []).some((x) => x.key === sv.key);
              return (
                <button
                  key={sv.key}
                  type="button"
                  className="pg-chip-btn"
                  aria-pressed={service === sv.key}
                  disabled={!onGate}
                  title={onGate ? undefined : t('book.serviceOtherGate')}
                  onClick={() => { setService(sv.key); setPicked(null); }}
                >
                  {bi(sv, lang)}
                </button>
              );
            })}
          </div>

          <div className="pg-book-legend">
            <span><i className="pg-dot pg-dot-open" /> {t('book.legendOpen')}</span>
            <span><i className="pg-dot pg-dot-full" /> {t('book.legendFull')}</span>
            <span><i className="pg-dot pg-dot-past" /> {t('book.legendPast')}</span>
            <span className="pg-muted">{t('book.capacity', { n: day.capacity })}</span>
            {firstOpen && (
              <button type="button" className="pg-btn pg-btn-sm pg-book-next" onClick={() => pick(firstOpen)}>
                {t('book.nextOpen', { time: fmtTime(firstOpen.from, lang) })}
              </button>
            )}
          </div>

          <div className="pg-book-grid" role="group" aria-label={t('book.slots')}>
            {rows.map((r) => (
              <div className="pg-book-row" key={r.hour}>
                <div className="pg-book-slots">
                  {r.slots.map((s) => {
                    const st = serviceState(s);
                    const state = st ? st.state : s.state;
                    return (
                      <button
                        key={s.from}
                        type="button"
                        className={'pg-slot pg-slot-' + state + (picked?.from === s.from ? ' pg-slot-picked' : '')}
                        aria-pressed={picked?.from === s.from}
                        disabled={state !== 'open'}
                        onClick={() => pick(s)}
                      >
                        <span className="pg-slot-time">{fmtTime(s.from, lang)}</span>
                        <span className="pg-slot-count">
                          {state === 'full' ? t('book.full') : state === 'past' ? t('book.past') : t('book.left', { n: st ? st.available : s.available })}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {picked && (
        <div className="pg-card" style={{ marginTop: 16 }}>
          <div className="pg-card-head">
            <h2 className="pg-card-title">{t('book.formTitle')}</h2>
            <span className="pg-chip pg-chip-permitted">
              {picked.gate} · {bi(day.services.find((x) => x.key === service), lang)} · {isToday ? t('book.today') : fmtDate(picked.from, lang)} · {fmtTime(picked.from, lang)}
            </span>
          </div>
          <div className="pg-card-body">
            <div className="pg-form pg-form-2">
              <div className="pg-field">
                <label className="pg-label" htmlFor="b-plate">{t('checkin.plate')}</label>
                <label className="pg-label" htmlFor="b-company">{t('book.company')}</label>
              <input id="b-company" className="pg-input" maxLength={80} autoComplete="organization"
                value={form.company} onChange={(e) => setForm({ ...form, company: e.target.value })} />
              <p className="pg-hint">{t('book.companyHint')}</p>

              <input id="b-plate" className={'pg-input pg-input-mono' + (errorField === 'plate' ? ' pg-input-bad' : '')}
                  value={form.plate} onChange={(e) => setForm({ ...form, plate: e.target.value })}
                  placeholder="س ط ص 4521" autoComplete="off" dir="auto" />
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="b-container">{t('checkin.container')}</label>
                <input id="b-container" className={'pg-input pg-input-mono' + (errorField === 'container' ? ' pg-input-bad' : '')}
                  value={form.container} onChange={(e) => setForm({ ...form, container: e.target.value.toUpperCase() })}
                  placeholder="MSCU4183723" autoComplete="off" dir="ltr" maxLength={15} />
                <span className="pg-hint">{t('book.containerHint')}</span>
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="b-driver">{t('book.driverName')}</label>
                <input id="b-driver" className={'pg-input' + (errorField === 'driverName' ? ' pg-input-bad' : '')}
                  value={form.driverName} onChange={(e) => setForm({ ...form, driverName: e.target.value })} autoComplete="off" />
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="b-driverid">{t('book.driverId')}</label>
                <input id="b-driverid" className={'pg-input pg-input-mono' + (errorField === 'driverId' ? ' pg-input-bad' : '')}
                  value={form.driverId} onChange={(e) => setForm({ ...form, driverId: latinDigits(e.target.value).replace(/[^0-9]/g, '') })}
                  inputMode="numeric" placeholder="29100000009503" dir="ltr" maxLength={14} autoComplete="off" />
                <span className="pg-hint">{t('book.driverIdHint')}</span>
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="b-phone">{t('book.driverPhone')}</label>
                <input id="b-phone" className={'pg-input pg-input-mono' + (errorField === 'driverPhone' ? ' pg-input-bad' : '')}
                  value={form.driverPhone} onChange={(e) => setForm({ ...form, driverPhone: latinDigits(e.target.value) })}
                  inputMode="tel" placeholder="+20 10 0000 0000" dir="ltr" autoComplete="off" />
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="b-weight">{t('book.weight')}</label>
                <input id="b-weight" className={'pg-input pg-input-num' + (errorField === 'weightKg' ? ' pg-input-bad' : '')}
                  value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: latinDigits(e.target.value).replace(/[^\d]/g, '') })}
                  inputMode="numeric" placeholder="22000" />
                <span className="pg-hint">{t('common.kg')}</span>
              </div>
              <div className="pg-field">
                <label className="pg-label" htmlFor="b-cargo">{t('book.cargo')}</label>
                <select id="b-cargo" className="pg-input" value={form.cargo} onChange={(e) => setForm({ ...form, cargo: e.target.value })}>
                  {day.cargo.map((c) => <option key={c.key} value={c.key}>{bi(c, lang)}</option>)}
                </select>
              </div>
            </div>
            {error && <div className="pg-error" role="alert" style={{ marginTop: 12 }}>{error}</div>}
            <div className="pg-actions" style={{ marginTop: 16 }}>
              <button className="pg-btn pg-btn-primary" disabled={!formOk || busy} onClick={() => setConfirm(true)}>
                {t('book.confirm')}
              </button>
              <button className="pg-btn" onClick={() => { setPicked(null); setError(''); }}>{t('common.cancel')}</button>
            </div>
          </div>
        </div>
      )}

      <div className="pg-card" style={{ marginTop: 16 }}>
        <div className="pg-card-head">
          <h2 className="pg-card-title">{t('book.mine')}</h2>
          <span className="pg-count">{t('book.mineCount', { n: mine.length })}</span>
        </div>
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th>{t('col.ref')}</th>
                <th>{t('col.plate')}</th>
                <th>{t('checkin.container')}</th>
                <th>{t('book.slot')}</th>
                <th>{t('common.gate')}</th>
                <th>{t('col.status')}</th>
                <th>{t('col.action')}</th>
              </tr>
            </thead>
            <tbody>
              {mine.length === 0 && <tr><td colSpan={7} className="pg-muted">{t('book.mineEmpty')}</td></tr>}
              {mine.map((b) => (
                <tr key={b.id}>
                  <td className="pg-mono pg-strong">{b.ref}</td>
                  <td className="pg-mono">{b.plate}</td>
                  <td className="pg-mono" dir="ltr">{b.container}</td>
                  <td className="pg-num">{fmtDate(b.expectedArrival, lang)} · {fmtTime(b.expectedArrival, lang)}</td>
                  <td className="pg-mono">{b.gate}</td>
                  <td><span className={'pg-chip pg-chip-' + b.status}>{t('status.' + b.status)}</span></td>
                  <td><a className="pg-btn pg-btn-sm" href={b.passUrl} target="_blank" rel="noreferrer">{t('book.pass')}</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog
        open={linkOpen}
        onClose={() => setLinkOpen(false)}
        title={t('queue.share')}
        description={t('now.sub')}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="pg-btn" onClick={() => setLinkOpen(false)}>{t('common.close')}</button>
            <a
              className="pg-btn"
              href={'https://wa.me/?text=' + encodeURIComponent(link)}
              target="_blank"
              rel="noreferrer"
            >
              {t('queue.shareWhatsApp')}
            </a>
            <button type="button" className="pg-btn pg-btn-primary" data-autofocus onClick={async () => {
              try {
                await navigator.clipboard.writeText(link);
                toast.push(t('queue.shareCopied'));
              } catch {
                const el = document.getElementById('queue-link') as HTMLInputElement | null;
                el?.select();
              }
            }}>{t('common.copy')}</button>
          </>
        }
      >
        <div className="pg-field">
          <label className="pg-label" htmlFor="queue-link">{t('queue.share')}</label>
          <input id="queue-link" className="pg-input pg-input-mono" dir="ltr" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          <span className="pg-hint">{t('now.foot', { time: '—' })}</span>
        </div>
      </Dialog>

      <Dialog
        open={confirm}
        onClose={() => setConfirm(false)}
        title={t('book.confirmTitle')}
        description={picked ? picked.gate + ' · ' + fmtDate(picked.from, lang) + ' · ' + fmtTime(picked.from, lang) : undefined}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="pg-btn" onClick={() => setConfirm(false)}>{t('common.cancel')}</button>
            <button type="button" className="pg-btn pg-btn-primary" data-autofocus disabled={busy} onClick={submit}>
              {busy ? t('common.loading') : t('book.confirmYes')}
            </button>
          </>
        }
      >
        <dl className="pg-deflist">
          <div><dt>{t('checkin.plate')}</dt><dd className="pg-mono">{form.plate}</dd></div>
          <div><dt>{t('checkin.container')}</dt><dd className="pg-mono" dir="ltr">{form.container}</dd></div>
          <div><dt>{t('book.driverName')}</dt><dd>{form.driverName}</dd></div>
          <div><dt>{t('book.driverId')}</dt><dd className="pg-mono" dir="ltr">{form.driverId}</dd></div>
          <div><dt>{t('book.weight')}</dt><dd className="pg-num">{fmtNum(Number(form.weightKg) || 0)} {t('common.kg')}</dd></div>
          <div><dt>{t('book.cargo')}</dt><dd>{bi(day.cargo.find((c) => c.key === form.cargo), lang)}</dd></div>
          <div><dt>{t('book.service')}</dt><dd>{bi(day.services.find((x) => x.key === service), lang)}</dd></div>
        </dl>
      </Dialog>
    </>
  );
}
