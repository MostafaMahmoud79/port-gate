import { useEffect, useMemo, useState } from 'react';
import { api, type ContainerSummary, type Lang, type Repair as RepairRow, type StaffOut } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Kpi, Section } from '../components/bits';
import { errorText } from '../errors';
import { fmtDateTime, fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const POSITION_LABEL = (key: string) => 'position.' + key;

/** Repairs: the damage a survey found, the charge a manager approved, the work the
 *  workshop did, and the line it becomes on the customer's invoice. Every step
 *  says out loud when it is refused, so the desk is never left guessing. */
export default function Repairs({ t, lang, tick, canWrite, onBack, onOpenInvoice }: {
  t: T;
  lang: Lang;
  tick: number;
  canWrite: boolean;
  onBack: () => void;
  onOpenInvoice: (id: string) => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.repairs(), [tick]);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const [boxes, setBoxes] = useState<ContainerSummary[]>([]);
  const [surveying, setSurveying] = useState(false);
  const [approving, setApproving] = useState<RepairRow | null>(null);
  const [finishing, setFinishing] = useState<RepairRow | null>(null);
  const [billing, setBilling] = useState<RepairRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState('');
  // the dialog's action lives in its footer, so the form reports its own validity up
  const [surveyBad, setSurveyBad] = useState(true);
  const [approveBad, setApproveBad] = useState(false);
  const [finishBad, setFinishBad] = useState(true);
  const toast = useToast();

  useMeta({ title: t('repairs.title') + ' — ' + t('app.name'), description: t('repairs.sub') });

  useEffect(() => {
    api.staff().then((r) => setStaff(r.staff.filter((s) => s.active))).catch(() => setStaff([]));
    api.containers({ pageSize: 200 }).then((r) => setBoxes(r.containers.filter((c) => c.condition === 'damaged'))).catch(() => setBoxes([]));
  }, []);

  const staffPicker = useMemo(
    () => staff.map((s) => ({ id: s.id, label: s.name[lang] + ' — ' + t(POSITION_LABEL(s.position)) })),
    [staff, lang, t]
  );

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const rows = data.repairs;
  const surveyed = rows.filter((r) => r.status === 'surveyed').length;
  const approved = rows.filter((r) => r.status === 'approved').length;
  const toBill = rows.filter((r) => r.status === 'repaired').length;

  const act = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setFormError('');
    try {
      await fn();
      toast.push(done);
      setApproving(null);
      setFinishing(null);
      setBilling(null);
      setSurveying(false);
      reload();
    } catch (err) {
      // inside a dialog the reason goes where the eye already is, not only in a toast
      setFormError(errorText(t, err));
      toast.push(errorText(t, err), 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('money.backToMoney')}</button>
          <h1 className="pg-page-title">{t('repairs.title')}</h1>
          <p className="pg-page-sub">{t('repairs.sub')}</p>
        </div>
        {canWrite && (
          <div className="pg-inline-actions">
            <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => { setFormError(''); setSurveying(true); }}>{t('repairs.survey')}</button>
          </div>
        )}
      </div>

      <div className="pg-kpis pg-kpis-3">
        <Kpi label={t('repairs.kpi.surveyed')} value={String(surveyed)} />
        <Kpi label={t('repairs.kpi.approved')} value={String(approved)} tone={approved > 0 ? 'warn' : undefined} />
        <Kpi label={t('repairs.kpi.tobill')} value={String(toBill)} tone={toBill > 0 ? 'warn' : undefined} />
      </div>

      <Section title={t('repairs.listTitle')} sub={t('repairs.listSub')}>
        {rows.length === 0 ? (
          <>
            <p className="pg-hint">{t('repairs.none')}</p>
            <p className="pg-hint">{t('repairs.noneHint')}</p>
          </>
        ) : (
          <ul className="pg-rows">
            {rows.map((r) => {
              const chip = r.status === 'surveyed' ? 'pg-chip-warn'
                : r.status === 'approved' ? 'pg-chip-checked_in'
                  : r.status === 'invoiced' ? 'pg-chip-checked' : 'pg-chip-ok';
              return (
                <li key={r.id} className="pg-money-item">
                  <div className="pg-money-body">
                    <div className="pg-money-top">
                      <span className="pg-mono pg-strong">{r.containerNumber}</span>
                      <span className={'pg-chip ' + chip}>{t('repairs.status.' + r.status)}</span>
                      <span className="pg-num pg-strong pg-money-total">
                        {fmtMoney(r.status === 'surveyed' ? r.estimate : r.chargeAmount, r.currency)}
                      </span>
                    </div>
                    <div className="pg-money-line pg-muted">
                      <span>{r.damageCode}</span>
                      {r.surveyedByName && <span>{r.surveyedByName}</span>}
                      <span className="pg-num">{fmtDateTime(r.surveyedAt, lang)}</span>
                    </div>
                    {r.status !== 'surveyed' && (
                      <div className="pg-money-line pg-muted">
                        <span>{t('repairs.charge')}: {fmtMoney(r.chargeAmount, r.currency)}</span>
                        {r.approvedByName && <span>{r.approvedByName}</span>}
                      </div>
                    )}
                    {r.workshop && (
                      <div className="pg-money-line pg-muted">
                        <span>{r.workshop}</span>
                        <span className="pg-num">{t('repairs.cost')}: {fmtMoney(r.repairCost, r.currency)}</span>
                      </div>
                    )}
                    {r.note && <div className="pg-money-line pg-muted"><span>{r.note}</span></div>}
                    <div className="pg-inline-actions">
                      {canWrite && r.status === 'surveyed' && (
                        <button type="button" className="pg-btn pg-btn-sm" onClick={() => { setFormError(''); setApproving(r); }}>{t('repairs.approve')}</button>
                      )}
                      {canWrite && r.status === 'approved' && (
                        <button type="button" className="pg-btn pg-btn-sm" onClick={() => { setFormError(''); setFinishing(r); }}>{t('repairs.finish')}</button>
                      )}
                      {canWrite && r.status === 'repaired' && (
                        <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" onClick={() => { setFormError(''); setBilling(r); }}>{t('repairs.bill')}</button>
                      )}
                      {r.status === 'invoiced' && r.invoiceId && (
                        <button type="button" className="pg-link-btn" onClick={() => onOpenInvoice(r.invoiceId as string)}>{t('repairs.openInvoice')}</button>
                      )}
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      <Dialog open={surveying} onClose={() => setSurveying(false)} title={t('repairs.surveyTitle')}
        description={t('repairs.surveySub')} closeLabel={t('common.close')}
        footer={<>
          <button type="button" className="pg-btn" onClick={() => setSurveying(false)}>{t('common.cancel')}</button>
          <button type="submit" form="repair-survey" className="pg-btn pg-btn-primary" disabled={surveyBad || busy}>{t('repairs.survey')}</button>
        </>}>
        {formError && <p className="pg-form-error" role="alert">{formError}</p>}
        <SurveyForm t={t} lang={lang} boxes={boxes} staffOptions={staffPicker} busy={busy} formId="repair-survey" onBad={setSurveyBad}
          onSubmit={(body) => act(() => api.surveyRepair(body.containerId, {
            damageCode: body.damageCode, surveyedBy: body.surveyedBy, estimate: body.estimate,
            currency: body.currency, note: body.note || undefined
          }), t('repairs.saved'))} />
      </Dialog>

      <Dialog open={approving !== null} onClose={() => setApproving(null)} title={t('repairs.approveTitle')}
        description={t('repairs.approveSub')} closeLabel={t('common.close')}
        footer={<>
          <button type="button" className="pg-btn" onClick={() => setApproving(null)}>{t('common.cancel')}</button>
          <button type="submit" form="repair-approve" className="pg-btn pg-btn-primary" disabled={approveBad || busy}>{t('repairs.approve')}</button>
        </>}>
        {formError && <p className="pg-form-error" role="alert">{formError}</p>}
        {approving && (
          <ApproveForm t={t} repair={approving} staffOptions={staffPicker} busy={busy} formId="repair-approve" onBad={setApproveBad}
            onSubmit={(body) => act(() => api.approveRepair(approving.id, body), t('repairs.approved'))} />
        )}
      </Dialog>

      <Dialog open={finishing !== null} onClose={() => setFinishing(null)} title={t('repairs.finishTitle')}
        description={t('repairs.finishSub')} closeLabel={t('common.close')}
        footer={<>
          <button type="button" className="pg-btn" onClick={() => setFinishing(null)}>{t('common.cancel')}</button>
          <button type="submit" form="repair-finish" className="pg-btn pg-btn-primary" disabled={finishBad || busy}>{t('repairs.finish')}</button>
        </>}>
        {formError && <p className="pg-form-error" role="alert">{formError}</p>}
        {finishing && (
          <FinishForm t={t} repair={finishing} busy={busy} formId="repair-finish" onBad={setFinishBad}
            onSubmit={(body) => act(() => api.finishRepair(finishing.id, body), t('repairs.done'))} />
        )}
      </Dialog>

      <Dialog open={billing !== null} onClose={() => setBilling(null)} title={t('repairs.billTitle')}
        description={t('repairs.billSub')} closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setBilling(null)}>{t('common.cancel')}</button>}>
        {formError && <p className="pg-form-error" role="alert">{formError}</p>}
        {billing && (
          <div className="pg-form">
            <dl className="pg-facts">
              <div className="pg-fact"><dt className="pg-fact-label">{t('repairs.container')}</dt><dd className="pg-fact-value pg-mono">{billing.containerNumber}</dd></div>
              <div className="pg-fact"><dt className="pg-fact-label">{t('repairs.charge')}</dt><dd className="pg-fact-value pg-num pg-strong">{fmtMoney(billing.chargeAmount, billing.currency)}</dd></div>
            </dl>
            <button type="button" className="pg-btn pg-btn-primary" disabled={busy}
              onClick={() => act(async () => {
                const res = await api.billRepair(billing.id);
                toast.push(t('repairs.billed', { no: res.invoiceNo }));
              }, t('repairs.billed', { no: '' }))}>
              {t('repairs.bill')}
            </button>
          </div>
        )}
      </Dialog>
    </>
  );
}

function SurveyForm({ t, lang, boxes, staffOptions, busy, formId, onBad, onSubmit }: {
  t: T;
  lang: Lang;
  boxes: ContainerSummary[];
  staffOptions: { id: string; label: string }[];
  busy: boolean;
  formId: string;
  onBad: (bad: boolean) => void;
  onSubmit: (body: { containerId: string; damageCode: string; surveyedBy: string; estimate: number; currency: 'USD' | 'EGP'; note: string }) => void;
}) {
  const [containerId, setContainerId] = useState(boxes[0]?.id ?? '');
  const [damageCode, setDamageCode] = useState('');
  const [surveyedBy, setSurveyedBy] = useState(staffOptions[0]?.id ?? '');
  const [estimate, setEstimate] = useState('');
  const [currency, setCurrency] = useState<'USD' | 'EGP'>('EGP');
  const [note, setNote] = useState('');
  const value = Number(estimate);
  const bad = !containerId || !damageCode.trim() || !surveyedBy || !Number.isFinite(value) || value < 0;
  useEffect(() => { onBad(bad); }, [bad, onBad]);

  if (boxes.length === 0) return <p className="pg-hint">{t('repairs.noDamaged')}</p>;

  return (
    <form id={formId} className="pg-form" onSubmit={(e) => {
      e.preventDefault();
      if (bad) return;
      onSubmit({ containerId, damageCode: damageCode.trim().toUpperCase(), surveyedBy, estimate: Math.round(value * 100) / 100, currency, note });
    }}>
      <Field label={t('repairs.container')}>
        <select className="pg-input" value={containerId} onChange={(e) => setContainerId(e.target.value)}>
          {boxes.map((b) => <option key={b.id} value={b.id}>{b.number} — {b.line[lang]}</option>)}
        </select>
      </Field>
      <Field label={t('repairs.damage')}>
          <input className="pg-input" value={damageCode} onChange={(e) => setDamageCode(e.target.value)} placeholder="DENT-L" />
        </Field>
      <Field label={t('repairs.estimate')}>
        <input className="pg-input pg-num" inputMode="decimal" value={estimate} onChange={(e) => setEstimate(e.target.value)} placeholder="0.00" />
      </Field>
      {bad && <p className="pg-hint">{t('repairs.surveyWhy')}</p>}
      <Field label={t('tariff.currency')}>
        <select className="pg-input" value={currency} onChange={(e) => setCurrency(e.target.value as 'USD' | 'EGP')}>
          <option value="USD">USD</option>
          <option value="EGP">EGP</option>
        </select>
      </Field>
      <Field label={t('repairs.surveyedBy')}>
        <select className="pg-input" value={surveyedBy} onChange={(e) => setSurveyedBy(e.target.value)}>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
      <Field label={t('repairs.note')}>
        <input className="pg-input" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button type="submit" className="pg-btn pg-btn-primary" disabled={bad || busy}>{t('repairs.survey')}</button>
    </form>
  );
}

function ApproveForm({ t, repair, staffOptions, busy, formId, onBad, onSubmit }: {
  t: T;
  repair: RepairRow;
  staffOptions: { id: string; label: string }[];
  busy: boolean;
  formId: string;
  onBad: (bad: boolean) => void;
  onSubmit: (body: { approvedBy: string; chargeAmount: number }) => void;
}) {
  const [approvedBy, setApprovedBy] = useState(staffOptions[0]?.id ?? '');
  const [charge, setCharge] = useState(String(repair.estimate));
  const value = Number(charge);
  const bad = !approvedBy || !Number.isFinite(value) || value < 0;
  useEffect(() => { onBad(bad); }, [bad, onBad]);

  return (
    <form id={formId} className="pg-form" onSubmit={(e) => {
      e.preventDefault();
      if (bad) return;
      onSubmit({ approvedBy, chargeAmount: Math.round(value * 100) / 100 });
    }}>
      <dl className="pg-facts">
        <div className="pg-fact"><dt className="pg-fact-label">{t('repairs.container')}</dt><dd className="pg-fact-value pg-mono">{repair.containerNumber}</dd></div>
        <div className="pg-fact"><dt className="pg-fact-label">{t('repairs.damage')}</dt><dd className="pg-fact-value">{repair.damageCode}</dd></div>
        <div className="pg-fact pg-fact-wide"><dt className="pg-fact-label">{t('repairs.estimate')}</dt><dd className="pg-fact-value pg-num">{fmtMoney(repair.estimate, repair.currency)}</dd></div>
      </dl>
      <Field label={t('repairs.charge')}>
        <input className="pg-input pg-num" inputMode="decimal" value={charge} onChange={(e) => setCharge(e.target.value)} />
      </Field>
      <Field label={t('repairs.approvedBy')}>
        <select className="pg-input" value={approvedBy} onChange={(e) => setApprovedBy(e.target.value)}>
          {staffOptions.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
        </select>
      </Field>
    </form>
  );
}

function FinishForm({ t, repair, busy, formId, onBad, onSubmit }: {
  t: T;
  repair: RepairRow;
  busy: boolean;
  formId: string;
  onBad: (bad: boolean) => void;
  onSubmit: (body: { workshop: string; repairCost: number }) => void;
}) {
  const [workshop, setWorkshop] = useState('');
  const [cost, setCost] = useState('');
  const value = Number(cost);
  const bad = !workshop.trim() || !Number.isFinite(value) || value < 0;
  useEffect(() => { onBad(bad); }, [bad, onBad]);

  return (
    <form id={formId} className="pg-form" onSubmit={(e) => {
      e.preventDefault();
      if (bad) return;
      onSubmit({ workshop: workshop.trim(), repairCost: Math.round(value * 100) / 100 });
    }}>
      <dl className="pg-facts">
        <div className="pg-fact"><dt className="pg-fact-label">{t('repairs.charge')}</dt><dd className="pg-fact-value pg-num pg-strong">{fmtMoney(repair.chargeAmount, repair.currency)}</dd></div>
        <div className="pg-fact"><dt className="pg-fact-label">{t('repairs.damage')}</dt><dd className="pg-fact-value">{repair.damageCode}</dd></div>
      </dl>
      <Field label={t('repairs.workshop')}>
        <input className="pg-input" value={workshop} onChange={(e) => setWorkshop(e.target.value)} />
      </Field>
      <Field label={t('repairs.cost')}>
        <input className="pg-input pg-num" inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="0.00" />
      </Field>
    </form>
  );
}
