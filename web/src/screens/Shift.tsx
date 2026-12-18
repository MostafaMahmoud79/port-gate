import { useEffect, useMemo, useState } from 'react';
import { api, type Lang, type Shift as ShiftRow, type StaffOut } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Kpi, Section } from '../components/bits';
import { errorText } from '../errors';
import { fmtDateTime, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const POSITION_LABEL = (key: string) => 'position.' + key;

/** The shift, from the float that opens it to the count that closes it: what
 *  came in, what went out with its reference, and the difference stated plainly
 *  rather than folded away. A closed shift is a record, not a form. */
export default function Shift({ t, lang, tick, canWrite, onBack }: {
  t: T;
  lang: Lang;
  tick: number;
  canWrite: boolean;
  onBack: () => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.shift(), [tick]);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const [opening, setOpening] = useState(false);
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useMeta({ title: t('shift.title') + ' — ' + t('app.name'), description: t('shift.sub') });

  useEffect(() => {
    api.staff().then((r) => setStaff(r.staff.filter((s) => s.active))).catch(() => setStaff([]));
  }, []);

  const staffPicker = useMemo(
    () => staff.map((s) => ({ id: s.id, label: s.name[lang] + ' — ' + t(POSITION_LABEL(s.position)) })),
    [staff, lang, t]
  );

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const open: ShiftRow | null = data.shift;
  const closed: ShiftRow | null = data.lastClosed;
  const record = open ?? closed;
  const payments = data.movements.payments;
  const expenses = data.movements.expenses;
  const cashIn = payments.filter((p) => p.method === 'cash').reduce((s, p) => s + p.amount, 0);
  const cashOut = expenses.reduce((s, e) => s + e.amount, 0);
  const expected = record ? Math.round((record.float + cashIn - cashOut) * 100) / 100 : 0;
  const currency = record?.currency ?? 'USD';
  const diff = record && record.counted !== null ? record.difference ?? 0 : null;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('money.backToMoney')}</button>
          <h1 className="pg-page-title">{t('shift.title')}</h1>
          <p className="pg-page-sub">{open ? t('shift.openSub') : closed ? t('shift.closedSub') : t('shift.sub')}</p>
        </div>
        {canWrite && (
          <div className="pg-inline-actions">
            {open ? (
              <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => setClosing(true)}>{t('shift.close')}</button>
            ) : (
              <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => setOpening(true)}>{t('shift.open')}</button>
            )}
          </div>
        )}
      </div>

      {!record ? (
        <Section title={t('shift.none')} sub={t('shift.noneSub')}>
          <p className="pg-hint">{t('shift.noneHint')}</p>
        </Section>
      ) : (
        <>
          <Section title={t('shift.drawer')} sub={t('shift.drawerSub')}>
            <div className="pg-kpis pg-kpis-3">
              <Kpi label={t('shift.float')} value={fmtMoney(record.float, currency)} hint={t('shift.floatHint')} />
              <Kpi label={t('money.cashIn')} value={fmtMoney(cashIn, currency)} tone="ok" />
              <Kpi label={t('money.cashOut')} value={fmtMoney(cashOut, currency)} tone={cashOut > 0 ? 'warn' : undefined} />
            </div>
            <dl className="pg-facts">
              <div className="pg-fact"><dt className="pg-fact-label">{t('shift.cashier')}</dt><dd className="pg-fact-value">{record.cashierName}</dd></div>
              {record.closedAt ? (
                <div className="pg-fact"><dt className="pg-fact-label">{t('shift.closedBy')}</dt><dd className="pg-fact-value">{record.closedByName || '—'}</dd></div>
              ) : (
                <div className="pg-fact"><dt className="pg-fact-label">{t('shift.expected')}</dt><dd className="pg-fact-value pg-num">{fmtMoney(expected, currency)}</dd></div>
              )}
              <div className="pg-fact pg-fact-wide"><dt className="pg-fact-label">{t('shift.openedAt')}</dt><dd className="pg-fact-value pg-num">{fmtDateTime(record.openedAt, lang)}</dd></div>
              {record.closedAt && (
                <div className="pg-fact pg-fact-wide"><dt className="pg-fact-label">{t('shift.closedAt')}</dt><dd className="pg-fact-value pg-num">{fmtDateTime(record.closedAt, lang)}</dd></div>
              )}
              {record.closedAt && (
                <div className="pg-fact"><dt className="pg-fact-label">{t('shift.expected')}</dt><dd className="pg-fact-value pg-num">{fmtMoney(record.expected ?? expected, currency)}</dd></div>
              )}
              {record.closedAt && (
                <div className="pg-fact"><dt className="pg-fact-label">{t('shift.counted')}</dt><dd className="pg-fact-value pg-num pg-strong">{fmtMoney(record.counted ?? 0, currency)}</dd></div>
              )}
              {record.closedAt && (
                <div className="pg-fact pg-fact-wide">
                  <dt className="pg-fact-label">{t('shift.difference')}</dt>
                  <dd className="pg-fact-value">
                    <span className={'pg-chip ' + (diff === 0 ? 'pg-chip-checked' : diff !== null && diff < 0 ? 'pg-chip-rejected' : 'pg-chip-warn')}>
                      {diff === 0 ? t('shift.even') : diff !== null && diff < 0 ? t('shift.short', { n: fmtMoney(Math.abs(diff), currency) }) : t('shift.over', { n: fmtMoney(diff ?? 0, currency) })}
                    </span>
                  </dd>
                </div>
              )}
            </dl>
            {record.closedAt && <p className="pg-hint">{t('shift.locked')}</p>}
            {record.note ? <p className="pg-hint">{t('shift.note')}: {record.note}</p> : null}
          </Section>

          <Section title={t('shift.movements')} sub={t('shift.movementsSub')}>
            {payments.length === 0 && expenses.length === 0 ? (
              <p className="pg-hint">{t('shift.noMovements')}</p>
            ) : (
              <ul className="pg-rows">
                {payments.map((p) => (
                  <li key={p.id} className="pg-money-item">
                    <div className="pg-money-body">
                      <div className="pg-money-top">
                        <span className="pg-mono pg-strong">{p.no}</span>
                        <span className="pg-num pg-strong pg-money-total">{fmtMoney(p.amount, p.currency)}</span>
                        <span className="pg-chip pg-chip-checked">{t('money.method.' + p.method)}</span>
                      </div>
                      <div className="pg-money-line pg-muted">
                        <span>{t('shift.in')} · {p.invoice}</span>
                        <span>{p.by}</span>
                        <span className="pg-num">{fmtDateTime(p.at, lang)}</span>
                      </div>
                    </div>
                  </li>
                ))}
                {expenses.map((e) => (
                  <li key={e.id} className="pg-money-item">
                    <div className="pg-money-body">
                      <div className="pg-money-top">
                        <span className="pg-strong">{t('money.exp.' + e.category)}</span>
                        <span className="pg-num pg-strong pg-money-total">{fmtMoney(e.amount, e.currency)}</span>
                        <span className="pg-chip pg-chip-warn">{t('shift.out')}</span>
                      </div>
                      <div className="pg-money-line pg-muted">
                        <span>{e.description}</span>
                        <span>{e.by}</span>
                        <span className="pg-num">{fmtDateTime(e.at, lang)}</span>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </>
      )}

      <Dialog
        open={opening}
        onClose={() => setOpening(false)}
        title={t('shift.openTitle')}
        description={t('shift.openSub2')}
        closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setOpening(false)}>{t('common.cancel')}</button>}
      >
        <OpenForm
          t={t}
          staffOptions={staffPicker}
          busy={busy}
          onSubmit={async (body) => {
            setBusy(true);
            try {
              await api.openShift(body);
              toast.push(t('shift.opened'));
              setOpening(false);
              reload();
            } catch (err) {
              toast.push(errorText(t, err), 'error');
            } finally {
              setBusy(false);
            }
          }}
        />
      </Dialog>

      <Dialog
        open={closing}
        onClose={() => setClosing(false)}
        title={t('shift.closeTitle')}
        description={t('shift.closeSub')}
        closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setClosing(false)}>{t('common.cancel')}</button>}
      >
        {record && (
          <CloseForm
            t={t}
            staffOptions={staffPicker}
            expected={expected}
            currency={currency}
            busy={busy}
            onSubmit={async (body) => {
              setBusy(true);
              try {
                const res = await api.closeShift({ id: record.id, ...body });
                const d = res.shift.difference ?? 0;
                toast.push(d === 0
                  ? t('shift.closedEven')
                  : d < 0
                    ? t('shift.closedShort', { n: fmtMoney(Math.abs(d), currency) })
                    : t('shift.closedOver', { n: fmtMoney(d, currency) }));
                setClosing(false);
                reload();
              } catch (err) {
                toast.push(errorText(t, err), 'error');
              } finally {
                setBusy(false);
              }
            }}
          />
        )}
      </Dialog>
    </>
  );
}

function OpenForm({ t, staffOptions, busy, onSubmit }: {
  t: T;
  staffOptions: { id: string; label: string }[];
  busy: boolean;
  onSubmit: (body: { cashier: string; float: number; currency: 'USD' | 'EGP' }) => void;
}) {
  const [cashier, setCashier] = useState(staffOptions[0]?.id ?? '');
  const [float, setFloat] = useState('0');
  const [currency, setCurrency] = useState<'USD' | 'EGP'>('USD');
  const value = Number(float);
  const bad = !Number.isFinite(value) || value < 0 || !cashier;

  return (
    <form
      className="pg-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (bad) return;
        onSubmit({ cashier, float: Math.round(value * 100) / 100, currency });
      }}
    >
      <Field label={t('shift.cashier')}>
        <select className="pg-input" value={cashier} onChange={(e) => setCashier(e.target.value)} required>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      <div className="pg-form-2">
        <Field label={t('shift.float')} hint={t('shift.floatHint')}>
          <input className="pg-input pg-input-num" inputMode="decimal" value={float} onChange={(e) => setFloat(e.target.value)} required />
        </Field>
        <Field label={t('money.method')}>
          <select className="pg-input" value={currency} onChange={(e) => setCurrency(e.target.value === 'EGP' ? 'EGP' : 'USD')}>
            <option value="USD">USD</option>
            <option value="EGP">EGP</option>
          </select>
        </Field>
      </div>
      <button className="pg-btn pg-btn-primary" type="submit" disabled={busy || bad}>
        {busy ? t('common.saving') : t('shift.openSubmit')}
      </button>
    </form>
  );
}

function CloseForm({ t, staffOptions, expected, currency, busy, onSubmit }: {
  t: T;
  staffOptions: { id: string; label: string }[];
  expected: number;
  currency: 'USD' | 'EGP';
  busy: boolean;
  onSubmit: (body: { counted: number; closedBy: string; note?: string }) => void;
}) {
  const [counted, setCounted] = useState(String(expected));
  const [closedBy, setClosedBy] = useState(staffOptions[0]?.id ?? '');
  const [note, setNote] = useState('');
  const value = Number(counted);
  const bad = !Number.isFinite(value) || value < 0 || !closedBy;
  const diff = Number.isFinite(value) ? Math.round((value - expected) * 100) / 100 : 0;

  return (
    <form
      className="pg-form"
      onSubmit={(e) => {
        e.preventDefault();
        if (bad) return;
        onSubmit({ counted: Math.round(value * 100) / 100, closedBy, note: note || undefined });
      }}
    >
      <dl className="pg-facts">
        <div className="pg-fact"><dt className="pg-fact-label">{t('shift.expected')}</dt><dd className="pg-fact-value pg-num pg-strong">{fmtMoney(expected, currency)}</dd></div>
        <div className="pg-fact">
          <dt className="pg-fact-label">{t('shift.difference')}</dt>
          <dd className="pg-fact-value">
            {diff === 0 ? t('shift.even') : diff < 0 ? t('shift.short', { n: fmtMoney(Math.abs(diff), currency) }) : t('shift.over', { n: fmtMoney(diff, currency) })}
          </dd>
        </div>
      </dl>
      <Field label={t('shift.counted')} hint={t('shift.countedHint')}>
        <input className="pg-input pg-input-num" inputMode="decimal" value={counted} onChange={(e) => setCounted(e.target.value)} required />
      </Field>
      <Field label={t('shift.closedBy')}>
        <select className="pg-input" value={closedBy} onChange={(e) => setClosedBy(e.target.value)} required>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      <Field label={t('box.note')} hint={t('common.optional')}>
        <input className="pg-input" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button className="pg-btn pg-btn-primary" type="submit" disabled={busy || bad}>
        {busy ? t('common.saving') : t('shift.closeSubmit')}
      </button>
    </form>
  );
}
