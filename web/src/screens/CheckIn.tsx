import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, Booking, Check, Checkin, Lang, Waiting } from '../api';
import { bi, fmtNum, fmtTime, latinDigits } from '../i18n';
import { TruckArt } from '../components/TruckArt';
import Attachments from '../components/Attachments';
import { useMeta, useToast } from '../components/ui';
import Combobox, { useLearned } from '../components/Combobox';
import Tabs from '../components/Tabs';
import Timeline from '../components/Timeline';
import Dialog from '../components/Dialog';
import ScanCode, { ScanResult } from '../components/ScanCode';
import { readCache, writeCache } from '../cache';

type T = (k: string, v?: Record<string, string | number>) => string;
type Preview = { checks: Check[]; failed: string[]; verdict: 'ok' | 'mismatch'; suggestedReason: string | null };
const REASONS = ['overweight', 'plate_mismatch', 'container_mismatch', 'missing_doc'] as const;

export default function CheckIn({ t, lang, bookingId, tick, bump, onSelect, onGoBookings }: {
  t: T; lang: Lang; bookingId: string | null; tick: number; bump: () => void;
  onSelect: (id: string | null) => void; onGoBookings: () => void;
}) {
  const [waiting, setWaiting] = useState<Booking[]>(() => readCache<Booking[]>('checkin:waiting') ?? []);
  const [booking, setBooking] = useState<Booking | null>(null);
  const [form, setForm] = useState({ plate: '', container: '', sealNo: '', driverId: '', weightKg: '' });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [reason, setReason] = useState<string>('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ kind: 'permit' | 'escalated'; checkin: Checkin; waiting?: Waiting; statementUrl?: string } | null>(null);
  const toast = useToast();
  const [known, setKnown] = useState<{ plates: string[]; containers: string[]; drivers: string[] }>(
    () => readCache<{ plates: string[]; containers: string[]; drivers: string[] }>('suggest') ?? { plates: [], containers: [], drivers: [] });
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [scanOpen, setScanOpen] = useState(false);
  const scannedContainer = useRef('');

  useEffect(() => {
    api.suggest()
      .then((r) => { setKnown(r); writeCache('suggest', r); })
      .catch(() => { /* keep whatever the device already has */ });
  }, []);

  const plateList = useLearned(known.plates);
  const containerList = useLearned(known.containers);
  const driverList = useLearned(known.drivers);

  useMeta({ title: t('checkin.title') + ' — ' + t('app.name'), description: t('checkin.pick') });

  useEffect(() => {
    if (bookingId) return;
    api.bookings({ status: 'expected', pageSize: 50 })
      .then((r) => { setWaiting(r.bookings); writeCache('checkin:waiting', r.bookings); })
      .catch(() => setError(t('common.error')));
  }, [bookingId, tick]);

  useEffect(() => {
    if (!bookingId) { setBooking(null); return; }
    setDone(null); setPreview(null); setError('');
    // A container scanned at the barrier is already measured: keep it in the form.
    setForm({ plate: '', container: scannedContainer.current, sealNo: '', driverId: '', weightKg: '' });
    scannedContainer.current = '';
    setReason('');
    api.booking(bookingId).then((r) => setBooking(r.booking)).catch(() => setError(t('common.error')));
  }, [bookingId]);

  // A scanned container opens its own booking; a scanned plate fills the plate.
  // This is the barrier flow: the guard points the phone at the label instead of
  // typing eleven characters with gloves on.
  const onScanned = (r: ScanResult) => {
    setScanOpen(false);
    if (r.kind === 'container') {
      setForm((f) => ({ ...f, container: r.value }));
      const hit = waiting.find((b) => String(b.container).toUpperCase() === r.value);
      if (hit && hit.id !== booking?.id) { scannedContainer.current = r.value; onSelect(hit.id); return; }
      if (!hit) toast.push(t('scan.notFound'), 'info');
      else if (booking && String(booking.container).toUpperCase() !== r.value) toast.push(t('scan.different'), 'info');
    } else if (r.kind === 'plate') {
      setForm((f) => ({ ...f, plate: r.value }));
    } else {
      const hit = waiting.find((b) => String(b.ref).toUpperCase() === r.value);
      if (hit) onSelect(hit.id);
      else toast.push(t('scan.notFound'), 'info');
    }
  };

  const needsSeal = !!(booking?.sealNo && String(booking.sealNo).trim());
  const complete = form.plate.trim() !== '' && form.container.trim() !== '' && form.driverId.trim() !== '' &&
    Number(form.weightKg) > 0 && (!needsSeal || form.sealNo.trim() !== '');

  useEffect(() => {
    if (!booking || !complete || done) return;
    let alive = true;
    const id = setTimeout(() => {
      api.preview(booking.id, form).then((r) => {
        if (!alive) return;
        setPreview(r);
        setReason((prev) => prev || r.suggestedReason || '');
      }).catch(() => {});
    }, 250);
    return () => { alive = false; clearTimeout(id); };
  }, [form, booking, complete, done]);

  const idleChecks = useMemo<Check[]>(() => {
    if (!booking) return [];
    return [
      { key: 'plate', ok: false, expected: booking.plate, actual: null },
      { key: 'container', ok: false, expected: booking.container, actual: null },
      ...(booking.sealNo ? [{ key: 'seal' as const, ok: false, expected: booking.sealNo, actual: null }] : []),
      { key: 'weight', ok: false, expected: booking.expectedWeightKg, actual: null },
      { key: 'window', ok: false, expected: booking.expectedArrival, actual: null }
    ];
  }, [booking]);

  const checks = preview?.checks ?? idleChecks;
  const verdict = preview?.verdict ?? null;

  const submit = async (action: 'permit' | 'escalate') => {
    if (!booking || !preview) return;
    setBusy(true); setError('');
    try {
      const r = await api.checkin(booking.id, form);
      if (action === 'permit') {
        const p = await api.permit(r.checkin.id);
        setDone({ kind: 'permit', checkin: p.checkin, waiting: p.waiting, statementUrl: p.booking.statementUrl });
        toast.push(t('toast.permitted', { permit: p.checkin.permitNo || '' }));
      } else {
        const e = await api.escalate(r.checkin.id, reason || 'overweight');
        setDone({ kind: 'escalated', checkin: e.checkin });
        toast.push(t('toast.escalated'), 'info');
      }
      bump();
    } catch (err) {
      const code = err instanceof ApiError ? err.code : undefined;
      setError(code === 'already_processed' ? t('checkin.escalated')
        : code === 'cargo_not_released' ? t('appt.refusedBody')
        : t('common.error'));
    } finally {
      setBusy(false);
    }
  };

  if (!bookingId) {
    return (
      <>
        <div className="pg-page-head">
          <div>
            <h1 className="pg-page-title">{t('checkin.title')}</h1>
            <p className="pg-page-sub">{t('checkin.pick')}</p>
          </div>
          <button className="pg-btn pg-btn-primary" onClick={() => setScanOpen(true)}>{t('checkin.scan')}</button>
        </div>
        <div className="pg-card">
          {waiting.length === 0 ? (
            <div className="pg-empty">{t('checkin.noPending')}</div>
          ) : (
            <div className="pg-picklist">
              {waiting.map((b) => (
                <button key={b.id} className="pg-pickrow" onClick={() => onSelect(b.id)}>
                  <span className="pg-pickrow-main">
                    <span className="pg-mono pg-strong">{b.plate} · {b.ref}</span>
                    <span className="pg-cell-sub">{bi(b.company, lang)} · {bi(b.driver, lang)}</span>
                  </span>
                  {b.customs && b.customs.status !== 'released' && (
                    <span className="pg-chip pg-chip-exception">{t('customs.state.' + b.customs.status)}</span>
                  )}
                  <span className="pg-num pg-muted">{fmtTime(b.expectedArrival)}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <ScanCode open={scanOpen} onClose={() => setScanOpen(false)} onResult={onScanned} t={t} />
      </>
    );
  }

  if (!booking) return <div className="pg-empty">{error || t('common.loading')}</div>;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('checkin.title')}</h1>
          <p className="pg-page-sub">{bi(booking.company, lang)} · {t('common.gate')} {booking.gate}</p>
        </div>
        <TruckArt width={116} className="pg-head-art" />
        <button className="pg-btn pg-btn-sm" onClick={onGoBookings}>{t('common.back')}</button>
      </div>

      <div className="pg-card">
        <div className="pg-booking-banner">
          <span className="pg-booking-ref">{booking.ref}</span>
          <span className={'pg-chip pg-chip-' + booking.status}>{t('status.' + booking.status)}</span>
          <span className="pg-booking-meta">
            <span>{bi(booking.driver, lang)}</span>
            <span className="pg-mono" dir="ltr">{booking.phone}</span>
            <span>{bi(booking.cargo, lang)}</span>
          </span>
        </div>

        {booking.customs && (() => {
          const c = booking.customs;
          const state = c.status === 'released' ? 'released' : c.status === 'held' ? 'held' : 'pending';
          const missing = c.missingDocs.map((k) => t('doc.' + k));
          return (
            <div className={'pg-customs-strip pg-customs-' + state}>
              <div className="pg-customs-line">
                <span className={'pg-chip pg-chip-' + (state === 'released' ? 'permitted' : 'rejected')}>
                  {t('customs.state.' + state)}
                </span>
                <b>{t('checkin.customsTitle')}</b>
                <span className="pg-mono" dir="ltr">{c.declarationNo}</span>
                {state !== 'released' && <span className="pg-muted">{t('customs.atStep', { step: t('step.' + c.current) })}</span>}
              </div>
              {missing.length > 0 && <div className="pg-customs-detail">{t('customs.missingList', { list: missing.join('، ') })}</div>}
              {c.rejection && <div className="pg-customs-detail">{t('customs.rejectionReason.' + c.rejection.reason)} — {c.rejection.note}</div>}
              <div className={'pg-customs-note ' + (state === 'released' ? 'pg-customs-ok' : 'pg-customs-warn')}>
                {state === 'released' ? t('checkin.customsClear') : t('checkin.customsBlocked')}
              </div>
            </div>
          );
        })()}

        <Tabs
          id="trip"
          label={booking.ref}
          tabs={[
            {
              id: 'data',
              label: t('tabs.trip.data'),
              content: (
                <>
        
                      {done ? (
                        <div style={{ display: 'grid', gap: 16 }}>
                          {done.kind === 'permit' ? (
                            <div className="pg-permit">
                              <div className="pg-permit-label">{t('permit.title')}</div>
                              <div className="pg-permit-no">{done.checkin.permitNo}</div>
                              <div className="pg-permit-meta">
                                <span>{t('permit.at')}: <span className="pg-mono">{fmtTime(done.checkin.permitAt!)}</span></span>
                                <span>{t('permit.gate')}: <span className="pg-mono">{booking.gate}</span></span>
                                <span className="pg-mono">{booking.plate}</span>
                              </div>
                              {done.waiting && (
                                <div className="pg-waiting">
                                  <div className="pg-waiting-cell">
                                    <span className="pg-waiting-label">{t('waiting.title')}</span>
                                    <span className="pg-waiting-value">{t('waiting.minutes', { n: done.waiting.minutes })}</span>
                                  </div>
                                  <div className="pg-waiting-cell">
                                    <span className="pg-waiting-label">{t('waiting.amount')}</span>
                                    <span className="pg-waiting-value">
                                      {done.waiting.amount > 0
                                        ? fmtNum(done.waiting.amount) + ' ' + t('waiting.currency')
                                        : t('waiting.underGrace')}
                                    </span>
                                  </div>
                                  <div className="pg-waiting-actions">
                                    <a className="pg-btn pg-btn-sm" href={done.statementUrl || ('/statement/' + booking.ref)} target="_blank" rel="noreferrer">
                                      {t('waiting.statement')}
                                    </a>
                                    <img className="pg-qr-mini" src={booking.passUrl.replace('/pass/', '/api/public/trip/') + '/qr.svg'} alt={t('pass.qrHint')} />
                                  </div>
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="pg-verdict pg-verdict-fail">{t('checkin.escalatedBody', { ref: booking.ref })}</div>
                          )}
                          <div className="pg-actions">
                            <button className="pg-btn pg-btn-primary" onClick={() => { onSelect(null); setDone(null); bump(); }}>
                              {t('checkin.another')}
                            </button>
                            <button className="pg-btn" onClick={onGoBookings}>{t('nav.bookings')}</button>
                          </div>
                        </div>
                      ) : (
                        <div className="pg-split">
                          <div>
                            <h2 className="pg-card-title" style={{ marginBottom: 10 }}>{t('checkin.expected')}</h2>
                            <div className="pg-facts">
                              <div className="pg-fact">
                                <div className="pg-fact-label">{t('checkin.plate')}</div>
                                <div className="pg-fact-value pg-mono">{booking.plate}</div>
                              </div>
                              <div className="pg-fact">
                                <div className="pg-fact-label">{t('checkin.container')}</div>
                                <div className="pg-fact-value pg-mono">{booking.container}</div>
                              </div>
                              <div className="pg-fact">
                                <div className="pg-fact-label">{t('col.weight')}</div>
                                <div className="pg-fact-value pg-num">{fmtNum(booking.expectedWeightKg)} {t('common.kg')}</div>
                              </div>
                              <div className="pg-fact">
                                <div className="pg-fact-label">{t('col.arrival')}</div>
                                <div className="pg-fact-value pg-num">{fmtTime(booking.expectedArrival)}</div>
                              </div>
                            </div>

                            <h2 className="pg-card-title" style={{ margin: '20px 0 10px' }}>{t('checkin.actual')}</h2>
                            <div className="pg-scan-row">
                              <button type="button" className="pg-btn pg-btn-sm" onClick={() => setScanOpen(true)}>{t('checkin.scan')}</button>
                              <span className="pg-hint">{t('checkin.scanHint')}</span>
                            </div>
                            <div className="pg-form">
                              <Combobox
                                id="plate"
                                label={t('checkin.plate')}
                                value={form.plate}
                                onChange={(v) => setForm((f) => ({ ...f, plate: v }))}
                                options={plateList.options}
                                onRemember={plateList.remember}
                                placeholder={booking.plate}
                                hint={t('checkin.typeOrPick')}
                                required
                                autoFocus
                                emptyLabel={t('checkin.noMatch')}
                              />
                              <Combobox
                                id="container"
                                label={t('checkin.container')}
                                value={form.container}
                                onChange={(v) => setForm((f) => ({ ...f, container: v }))}
                                options={containerList.options}
                                onRemember={containerList.remember}
                                placeholder={booking.container}
                                required
                                emptyLabel={t('checkin.noMatch')}
                              />
                              {needsSeal && (
                                <div className="pg-field">
                                  <label className="pg-label" htmlFor="seal">{t('checkin.seal')}</label>
                                  <input
                                    id="seal"
                                    className="pg-input pg-input-mono"
                                    dir="ltr"
                                    placeholder={booking.sealNo}
                                    value={form.sealNo}
                                    onChange={(e) => setForm({ ...form, sealNo: e.target.value.toUpperCase() })}
                                  />
                                  <span className="pg-hint">{t('checkin.sealHint')}</span>
                                </div>
                              )}
                              <Combobox
                                id="driverId"
                                label={t('checkin.driverId')}
                                value={form.driverId}
                                onChange={(v) => setForm((f) => ({ ...f, driverId: latinDigits(v).replace(/[^0-9]/g, '') }))}
                                options={driverList.options}
                                onRemember={driverList.remember}
                                placeholder={booking.driverId}
                                inputMode="numeric"
                                required
                                emptyLabel={t('checkin.noMatch')}
                              />
                              <div className="pg-field">
                                <label className="pg-label" htmlFor="weight">{t('checkin.weight')}</label>
                                <input id="weight" className="pg-input pg-input-num" inputMode="numeric" placeholder={String(booking.expectedWeightKg)}
                                  value={form.weightKg} onChange={(e) => setForm({ ...form, weightKg: latinDigits(e.target.value).replace(/[^\d]/g, '') })} />
                                <span className="pg-hint">{t('checkin.checksHint')}</span>
                              </div>
                            </div>
                          </div>

                          <div>
                            <h2 className="pg-card-title" style={{ marginBottom: 10 }}>{t('checkin.checks')}</h2>
                            <div className="pg-checks">
                              {checks.map((c) => {
                                const state = preview ? (c.ok ? 'ok' : 'fail') : 'idle';
                                let detail = '';
                                if (c.key === 'plate' || c.key === 'container' || c.key === 'seal') {
                                  detail = preview && c.actual
                                    ? t('variance.actual') + ': ' + c.actual
                                    : t('variance.expected') + ': ' + c.expected;
                                } else if (c.key === 'weight') {
                                  const pct = c.diffPct != null ? (c.diffPct * 100).toFixed(1) : null;
                                  detail = fmtNum(Number(c.expected)) + ' ' + t('common.kg') +
                                    (preview && c.actual != null
                                      ? ' · ' + (c.diffKg === 0 ? t('check.noDiff')
                                        : t('check.diff', { kg: fmtNum(Math.abs(c.diffKg || 0)), pct: pct! }))
                                      : '');
                                } else {
                                  detail = fmtTime(String(c.expected)) + (preview && c.lateMin != null
                                    ? ' · ' + (c.lateMin > 0 ? t('check.late', { n: c.lateMin }) : t('check.ontime'))
                                    : '');
                                }
                                return (
                                  <div key={c.key} className={'pg-check pg-check-' + state}>
                                    <span className="pg-check-icon">{state === 'ok' ? '✓' : state === 'fail' ? '✕' : '–'}</span>
                                    <div>
                                      <div className="pg-check-name">{t('check.' + c.key)}</div>
                                      <div className="pg-check-detail">{detail}</div>
                                    </div>
                                    <span className="pg-check-state">
                                      {state === 'ok' ? t('check.ok') : state === 'fail' ? t('check.fail') : '—'}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>

                            <div style={{ marginTop: 14 }}>
                              <div className={'pg-verdict ' + (verdict === 'ok' ? 'pg-verdict-ok' : verdict === 'mismatch' ? 'pg-verdict-fail' : 'pg-verdict-idle')}>
                                {verdict === 'ok' ? t('verdict.ok') : verdict === 'mismatch' ? t('verdict.fail') : t('checkin.fill')}
                              </div>
                            </div>

                            {preview && verdict === 'mismatch' && (
                              <div className="pg-field" style={{ marginTop: 14 }}>
                                <span className="pg-label" id="reason-label">{t('reason.label')}</span>
                                <div className="pg-chips" role="group" aria-labelledby="reason-label">
                                  {REASONS.map((r) => (
                                    <button
                                      key={r}
                                      type="button"
                                      className="pg-chip-btn"
                                      aria-pressed={reason === r}
                                      onClick={() => setReason(r)}
                                    >
                                      {t('reason.' + r)}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            {error && <div className="pg-error" style={{ marginTop: 12 }}>{error}</div>}

                            <div className="pg-actions" style={{ marginTop: 16 }}>
                              {verdict === 'ok' && (
                                <button
                                  className="pg-btn pg-btn-ok"
                                  disabled={busy || !booking.cargoReleased}
                                  title={booking.cargoReleased ? undefined : t('checkin.customsBlocked')}
                                  onClick={() => setConfirmOpen(true)}
                                >
                                  {t('action.permit')}
                                </button>
                              )}
                              {verdict === 'mismatch' && (
                                <button className="pg-btn pg-btn-danger" disabled={busy} onClick={() => submit('escalate')}>
                                  {t('action.escalate')}
                                </button>
                              )}
                              <button className="pg-btn" onClick={() => { onSelect(null); setDone(null); }}>
                                {t('common.cancel')}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                </>
              )
            },
            {
              id: 'evidence',
              label: t('tabs.trip.evidence'),
              content: (
                <div className="pg-card-body">
          
            
                          <div className="pg-split">
                            <Attachments t={t} booking={booking} stage="document" onChanged={setBooking} />
                            <Attachments t={t} booking={booking} stage="evidence" onChanged={setBooking} />
                          </div>
                </div>
              )
            },
            {
              id: 'timeline',
              label: t('tabs.trip.timeline'),
              content: (
                <div className="pg-card-body">
                  <Timeline t={t} entries={booking.timeline ?? []} />
                </div>
              )
            }
          ]}
        />
      </div>

      <ScanCode open={scanOpen} onClose={() => setScanOpen(false)} onResult={onScanned} t={t} />

      <Dialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t('checkin.confirmTitle')}
        description={t('checkin.confirmBody', { plate: form.plate, container: form.container, gate: booking.gate })}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="pg-btn" onClick={() => setConfirmOpen(false)}>{t('common.cancel')}</button>
            <button
              type="button"
              className="pg-btn pg-btn-ok"
              data-autofocus
              disabled={busy}
              onClick={() => { setConfirmOpen(false); submit('permit'); }}
            >
              {t('checkin.confirmBtn')}
            </button>
          </>
        }
      >
        <dl className="pg-deflist">
          <div><dt>{t('checkin.plate')}</dt><dd className="pg-mono">{form.plate}</dd></div>
          <div><dt>{t('checkin.container')}</dt><dd className="pg-mono" dir="ltr">{form.container}</dd></div>
          <div><dt>{t('pass.gate')}</dt><dd className="pg-mono">{booking.gate}</dd></div>
          <div><dt>{t('col.driver')}</dt><dd>{bi(booking.driver, lang)}</dd></div>
          <div><dt>{t('checkin.weight')}</dt><dd className="pg-num">{fmtNum(Number(form.weightKg))} {t('common.kg')}</dd></div>
          <div><dt>{t('permit.no')}</dt><dd>{t('checkin.permitOnConfirm')}</dd></div>
        </dl>
      </Dialog>
    </>
  );
}
