import { useEffect, useMemo, useState } from 'react';
import { api, ApiError, type ContainerDetail as Detail, type Lang, type MoneyInvoice, type Repair, type StaffOut } from '../api';
import { errorText } from '../errors';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Section, Slot, StatusChip } from '../components/bits';
import { Files } from '../components/Files';
import { Progress, StorageChart } from '../components/Charts';
import { MOVE_ICONS } from '../components/icons';
import { fmtDate, fmtDateTime, fmtMoney, fmtNum, fmtTime } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const POSITION_LABEL = (key: string) => 'position.' + key;

export default function ContainerDetail({ t, lang, id, tick, bump, onBack, onOpenInvoice, onOpenRepairs, canWrite }: {
  t: T; lang: Lang; id: string; tick: number; bump: () => void; onBack: () => void; onOpenInvoice: (id: string) => void; onOpenRepairs: () => void; canWrite: boolean;
}) {
  const { data, error, loading, reload } = useAsync<{ container: Detail }>(() => api.container(id), [id, tick]);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const [moving, setMoving] = useState(false);
  const [gating, setGating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [qr, setQr] = useState<string>('');
  const [moneyInv, setMoneyInv] = useState<MoneyInvoice | null>(null);
  const [issuing, setIssuing] = useState(false);
  const [repairs, setRepairs] = useState<Repair[]>([]);
  const toast = useToast();

  useMeta({ title: t('box.title') + ' — ' + t('app.name'), description: t('box.clockSub') });

  useEffect(() => {
    api.staff().then((r) => setStaff(r.staff.filter((s) => s.active))).catch(() => setStaff([]));
  }, []);

  // The repair orders on this box, so the container's own page tells the whole
  // story of it: what is damaged, what it costs, and whether it reached the invoice.
  useEffect(() => {
    if (!id) return;
    let alive = true;
    api.containerRepairs(id).then((r) => { if (alive) setRepairs(r.repairs); }).catch(() => undefined);
    return () => { alive = false; };
  }, [id, tick]);

  useEffect(() => {
    if (!id) return;
    api.qrLink(id).then((r) => setQr(r.url)).catch(() => setQr(''));
  }, [id]);

  // The stored invoice for this container, when one was issued: what it says is
  // the money record, not a second reckoning of the clock.
  useEffect(() => {
    let alive = true;
    api.invoices()
      .then((r) => { if (alive) setMoneyInv(r.invoices.find((i) => i.containerId === id) ?? null); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [id, tick]);

  const container = data?.container ?? null;

  const issueInvoice = async () => {
    if (!container) return;
    setIssuing(true);
    try {
      const res = await api.issueInvoice(container.id);
      setMoneyInv(res.invoice);
      toast.push(t('box.invoiceIssued', { no: res.invoice.no }));
      reload();
      bump();
    } catch (err) {
      toast.push(errorText(t, err), 'error');
    } finally {
      setIssuing(false);
    }
  };

  const staffPicker = useMemo(
    () => staff.map((s) => ({ id: s.id, label: s.name[lang] + ' — ' + t(POSITION_LABEL(s.position)) })),
    [staff, lang, t]
  );

  if (loading && !container) return <Skeleton rows={5} variant="detail" />;
  if (error || !container) return <ErrorState message={t('box.notFound')} onRetry={reload} retryLabel={t('common.retry')} />;

  const c = container;
  const pct = c.charge.freeDays + Math.max(1, c.charge.billableDays) > 0
    ? Math.min(100, Math.round((c.charge.days / (c.charge.freeDays + Math.max(1, c.charge.billableDays))) * 100))
    : 0;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('common.back')}</button>
          <h1 className="pg-page-title pg-mono">{c.number}</h1>
          <p className="pg-page-sub">
            {c.size}ft · {c.isoType} · {c.line[lang]} · {c.customer[lang]}
          </p>
        </div>
        <div className="pg-actions">
          <StatusChip status={c.status} t={t} />
          {canWrite && c.status !== 'delivered' && (
            <>
              <button type="button" className="pg-btn pg-btn-sm" onClick={() => setMoving(true)}>{t('box.move')}</button>
              <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => setGating(true)}>{t('box.release')}</button>
            </>
          )}
          <button type="button" className="pg-btn pg-btn-sm" onClick={() => onOpenInvoice(c.id)}>{t('box.invoice')}</button>
        </div>
      </div>

      <Section title={t('box.clock')} sub={t('box.clockSub')}>
        <div className="pg-clock">
          <div className="pg-clock-main">
            <span className="pg-clock-days pg-num">{c.charge.days}</span>
            <span className="pg-clock-label">{t('common.days')}</span>
          </div>
          <div className="pg-clock-facts">
            <div><span className="pg-muted">{t('box.freeDays')}</span><strong className="pg-num">{c.charge.freeDays}</strong></div>
            <div><span className="pg-muted">{t('box.billable')}</span><strong className="pg-num">{c.charge.billableDays}</strong></div>
            <div><span className="pg-muted">{t('box.rate')}</span><strong className="pg-num">{fmtMoney(c.charge.rate, c.charge.currency)}</strong></div>
            <div><span className="pg-muted">{t('box.due')}</span><strong className="pg-num pg-strong">{fmtMoney(c.charge.amount, c.charge.currency)}</strong></div>
          </div>
        </div>
        <div className="pg-prog-stack">
          <Progress
            value={Math.min(c.charge.days, c.charge.freeDays)}
            max={Math.max(1, c.charge.freeDays)}
            label={t('box.freeWindow')}
            unit={t('common.days')}
            hint={c.charge.days > c.charge.freeDays
              ? t('box.overFree', { n: c.charge.days - c.charge.freeDays })
              : t('box.freeLeft', { n: Math.max(0, c.charge.freeDays - c.charge.days) })}
            tone={c.charge.days > c.charge.freeDays ? 'warn' : undefined}
          />
          <Progress
            value={c.charge.amount}
            max={Math.max(1, c.invoice.total)}
            valueLabel={fmtMoney(c.charge.amount, c.charge.currency) + ' / ' + fmtMoney(c.invoice.total, c.invoice.currency)}
            label={t('box.due')}
            hint={t('box.rateHint', { rate: fmtMoney(c.charge.rate, c.charge.currency), n: c.charge.freeDays })}
          />
        </div>
        <div className="pg-chart-block">
          <StorageChart lines={c.charge.lines} currency={c.charge.currency} lang={lang} />
        </div>
        <p className="pg-hint">
          {c.charge.running ? t('box.running') : t('box.stopped')} ·{' '}
          {/* the two dates in one left-to-right run: in a right-to-left page a
              bare pair of numbers with an arrow between them swaps places, and
              the clock then reads as if it ended before it started */}
          <bdi dir="ltr" className="pg-num">
            {fmtDate(c.dischargedAt, lang)}{c.gateOutAt ? ' → ' + fmtDate(c.gateOutAt, lang) : ''}
          </bdi>
        </p>
      </Section>

      <Section title={t('box.identity')}>
        <dl className="pg-facts">
          <div className="pg-fact"><dt className="pg-fact-label">{t('containers.line')}</dt><dd className="pg-fact-value">{c.line[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('containers.customer')}</dt><dd className="pg-fact-value">{c.customer[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('containers.vessel')}</dt><dd className="pg-fact-value">{c.vessel ? c.vessel.name : t('common.nothing')}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('box.bl')}</dt><dd className="pg-fact-value pg-mono">{c.blNo || '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('box.acid')}</dt><dd className="pg-fact-value pg-mono">{c.acid || '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('box.seal')}</dt><dd className="pg-fact-value pg-mono">{c.sealNo || '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('box.weight')}</dt><dd className="pg-fact-value pg-num">{fmtNum(c.grossKg)} kg</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('containers.position')}</dt><dd className="pg-fact-value"><Slot position={c.position} t={t} /></dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('box.condition')}</dt><dd className="pg-fact-value">{c.condition === 'damaged' ? t('box.damaged') + (c.damageNote ? ' — ' + c.damageNote : '') : t('box.good')}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('box.releasedTo')}</dt><dd className="pg-fact-value">{c.releasedTo || '—'}</dd></div>
        </dl>
      </Section>

      <Section
        title={t('box.invoice')}
        sub={t('box.invoiceSub')}
        action={
          <div className="pg-inline-actions">
            {moneyInv ? (
              <span className={'pg-chip ' + (moneyInv.status === 'paid' ? 'pg-chip-checked' : moneyInv.balance > 0 ? 'pg-chip-warn' : '')}>
                {t('money.status.' + moneyInv.status)}
              </span>
            ) : canWrite && c.charge.amount > 0 ? (
              <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={issueInvoice} disabled={issuing}>
                {issuing ? t('common.saving') : t('box.issueInvoice')}
              </button>
            ) : null}
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => onOpenInvoice(c.id)}>{t('common.print')}</button>
          </div>
        }
      >
        {c.invoice.lines.length === 0 ? (
          <p className="pg-hint">{t('invoice.freeNote', { n: c.charge.freeDays })}</p>
        ) : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">{t('invoice.line')}</th>
                  <th scope="col">{t('invoice.date')}</th>
                  <th scope="col">{t('invoice.rate')}</th>
                  <th scope="col">{t('invoice.sum')}</th>
                </tr>
              </thead>
              <tbody>
                {c.invoice.lines.map((line) => (
                  <tr key={line.date + line.label.ar}>
                    <td>{line.label[lang]}</td>
                    <td className="pg-num">{line.date}</td>
                    <td className="pg-num">{fmtMoney(line.rate, c.invoice.currency)}</td>
                    <td className="pg-num">{fmtMoney(line.amount, c.invoice.currency)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row" colSpan={3}>{t('invoice.subtotal')}</th>
                  <td className="pg-num pg-strong">{fmtMoney(c.invoice.total, c.invoice.currency)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
        {moneyInv ? (
          <dl className="pg-facts pg-facts-money">
            <div className="pg-fact"><dt className="pg-fact-label">{t('money.invoiceNo')}</dt><dd className="pg-fact-value pg-mono">{moneyInv.no}</dd></div>
            <div className="pg-fact"><dt className="pg-fact-label">{t('money.billed')}</dt><dd className="pg-fact-value pg-num">{fmtMoney(moneyInv.total, moneyInv.currency)}</dd></div>
            <div className="pg-fact"><dt className="pg-fact-label">{t('money.paid')}</dt><dd className="pg-fact-value pg-num">{fmtMoney(moneyInv.paid, moneyInv.currency)}</dd></div>
            <div className="pg-fact"><dt className="pg-fact-label">{t('money.left')}</dt><dd className="pg-fact-value pg-num pg-strong">{fmtMoney(moneyInv.balance, moneyInv.currency)}</dd></div>
          </dl>
        ) : c.charge.amount > 0 ? (
          <p className="pg-hint">{t('box.issueFirst')}</p>
        ) : (
          <p className="pg-hint">{t('box.nothingDue')}</p>
        )}
      </Section>

      <Section title={t('repairs.title')} sub={t('box.repairsSub')}>
        {repairs.length === 0 ? (
          <p className="pg-hint">{t('box.noRepairs')}</p>
        ) : (
          <ul className="pg-rows">
            {repairs.map((r) => (
              <li key={r.id} className="pg-money-item">
                <div className="pg-money-body">
                  <div className="pg-money-top">
                    <span className="pg-strong">{r.damageCode}</span>
                    <span className={'pg-chip ' + (r.status === 'surveyed' ? 'pg-chip-warn' : r.status === 'invoiced' ? 'pg-chip-checked' : 'pg-chip-ok')}>
                      {t('repairs.status.' + r.status)}
                    </span>
                    <span className="pg-num pg-strong pg-money-total">{fmtMoney(r.status === 'surveyed' ? r.estimate : r.chargeAmount, r.currency)}</span>
                  </div>
                  <div className="pg-money-line pg-muted">
                    {r.surveyedByName && <span>{r.surveyedByName}</span>}
                    {r.workshop && <span>{r.workshop}</span>}
                    <span className="pg-num">{fmtDateTime(r.surveyedAt, lang)}</span>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
        <div className="pg-inline-actions">
          <button type="button" className="pg-btn pg-btn-sm" onClick={onOpenRepairs}>{t('box.openRepairs')}</button>
        </div>
      </Section>

      <Section title={t('box.moves')} sub={t('box.movesSub')}>
        {c.moves.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
          <ol className="pg-timeline">
            {c.moves.map((m) => {
              const Icon = MOVE_ICONS[m.kind];
              return (
                <li key={m.id} className="pg-timeline-item">
                  <span className="pg-timeline-dot" aria-hidden>{Icon ? <Icon size={13} strokeWidth={2} /> : null}</span>
                  <div>
                    <div className="pg-timeline-title">
                      {t('move.' + m.kind)} · <span className="pg-mono">{m.docNo ?? '—'}</span>
                    </div>
                    <div className="pg-timeline-meta">
                      {m.staffName[lang]} · {t(POSITION_LABEL(m.position))} · {fmtDateTime(m.at, lang)}
                    </div>
                    {m.note ? <div className="pg-cell-sub">{m.note}</div> : null}
                    {m.signatureName ? <div className="pg-cell-sub">{t('gate.signature')}: {m.signatureName}</div> : null}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </Section>

      <Files subjectType="container" subjectId={c.id} t={t} lang={lang} canWrite={canWrite} />

      <Section title={t('box.qr')} sub={t('box.qrSub')}>
        <div className="pg-qr-card">
          <img src={'/api/containers/' + c.id + '/qr.svg'} alt={t('box.qr')} width={132} height={132} />
          <div className="pg-qr-card-text">
            <p className="pg-hint pg-mono pg-break">{qr || '—'}</p>
            {qr && (
              <button
                type="button"
                className="pg-btn pg-btn-sm"
                onClick={() => { void navigator.clipboard?.writeText(qr); toast.push(t('common.copied')); }}
              >
                {t('common.copy')}
              </button>
            )}
          </div>
        </div>
      </Section>

      <Dialog
        open={moving}
        onClose={() => setMoving(false)}
        title={t('box.move')}
        closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setMoving(false)}>{t('common.cancel')}</button>}
      >
        <MoveForm
          t={t}
          staffOptions={staffPicker}
          initial={c.position}
          busy={busy}
          onSubmit={async (body) => {
            setBusy(true);
            try {
              await api.move(c.id, body);
              toast.push(t('box.moved'));
              setMoving(false);
              reload();
              bump();
            } catch (err) {
              toast.push(errorText(t, err), 'error');
            } finally {
              setBusy(false);
            }
          }}
        />
      </Dialog>

      <Dialog
        open={gating}
        onClose={() => setGating(false)}
        title={t('box.release')}
        description={t('gate.sub')}
        closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setGating(false)}>{t('common.cancel')}</button>}
      >
        <GateForm
          t={t}
          staffOptions={staffPicker}
          due={c.charge.amount}
          currency={c.charge.currency}
          busy={busy}
          onSubmit={async (body) => {
            setBusy(true);
            try {
              const res = await api.gateOut(c.id, body);
              toast.push(t('gate.done') + ' · ' + fmtMoney(res.invoice.total, res.invoice.currency));
              setGating(false);
              reload();
              bump();
            } catch (err) {
              toast.push(errorText(t, err), 'error');
            } finally {
              setBusy(false);
            }
          }}
        />
      </Dialog>
    </>
  );
}


export function MoveForm({ t, staffOptions, initial, busy, onSubmit }: {
  t: T;
  staffOptions: { id: string; label: string }[];
  initial: { block: string; row: number; tier: number } | null;
  busy: boolean;
  onSubmit: (body: { staffId: string; block: string; row: number; tier: number; note?: string }) => void;
}) {
  const [staffId, setStaffId] = useState(staffOptions[0]?.id ?? '');
  const [block, setBlock] = useState(initial?.block ?? 'A');
  const [row, setRow] = useState(String(initial?.row ?? 1));
  const [tier, setTier] = useState(String(initial?.tier ?? 1));
  const [note, setNote] = useState('');

  return (
    <form
      className="pg-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ staffId, block, row: Number(row) || 1, tier: Number(tier) || 1, note: note || undefined });
      }}
    >
      <Field label={t('box.pickStaff')}>
        <select className="pg-input" value={staffId} onChange={(e) => setStaffId(e.target.value)} required>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      <div className="pg-form-2">
        <Field label={t('box.block')}>
          <input className="pg-input pg-input-mono" value={block} maxLength={1} onChange={(e) => setBlock(e.target.value.toUpperCase())} required />
        </Field>
        <Field label={t('box.row')}>
          <input className="pg-input pg-input-num" inputMode="numeric" value={row} onChange={(e) => setRow(e.target.value)} required />
        </Field>
        <Field label={t('box.tier')}>
          <input className="pg-input pg-input-num" inputMode="numeric" value={tier} onChange={(e) => setTier(e.target.value)} required />
        </Field>
      </div>
      <Field label={t('box.note')}>
        <input className="pg-input" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button className="pg-btn pg-btn-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : t('common.save')}</button>
    </form>
  );
}

export function GateForm({ t, staffOptions, due, currency, busy, onSubmit }: {
  t: T;
  staffOptions: { id: string; label: string }[];
  due: number;
  currency: 'USD' | 'EGP';
  busy: boolean;
  onSubmit: (body: { staffId: string; releasedTo: string; condition: 'good' | 'damaged'; damageNote?: string; signatureName?: string }) => void;
}) {
  const [staffId, setStaffId] = useState(staffOptions[0]?.id ?? '');
  const [releasedTo, setReleasedTo] = useState('');
  const [condition, setCondition] = useState<'good' | 'damaged'>('good');
  const [damageNote, setDamageNote] = useState('');
  const [signatureName, setSignatureName] = useState('');

  return (
    <form
      className="pg-form"
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit({ staffId, releasedTo, condition, damageNote: damageNote || undefined, signatureName: signatureName || undefined });
      }}
    >
      <p className="pg-callout">{t('gate.dueAtGate')}: <strong className="pg-num">{fmtMoney(due, currency)}</strong></p>
      <Field label={t('gate.receivedBy')}>
        <select className="pg-input" value={staffId} onChange={(e) => setStaffId(e.target.value)} required>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      <Field label={t('gate.releasedTo')}>
        <input className="pg-input" value={releasedTo} onChange={(e) => setReleasedTo(e.target.value)} required placeholder={t('containers.customer')} />
      </Field>
      <Field label={t('gate.condition')}>
        <select className="pg-input" value={condition} onChange={(e) => setCondition(e.target.value === 'damaged' ? 'damaged' : 'good')}>
          <option value="good">{t('box.good')}</option>
          <option value="damaged">{t('box.damaged')}</option>
        </select>
      </Field>
      {condition === 'damaged' && (
        <Field label={t('gate.damageNote')}>
          <input className="pg-input" value={damageNote} onChange={(e) => setDamageNote(e.target.value)} required />
        </Field>
      )}
      <Field label={t('gate.signature')} hint={t('common.optional')}>
        <input className="pg-input" value={signatureName} onChange={(e) => setSignatureName(e.target.value)} />
      </Field>
      <button className="pg-btn pg-btn-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : t('gate.submit')}</button>
    </form>
  );
}
