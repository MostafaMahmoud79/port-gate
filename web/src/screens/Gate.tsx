import { useEffect, useState } from 'react';
import { api, ApiError, type ContainerSummary, type Lang, type StaffOut } from '../api';
import { errorText } from '../errors';
import { EmptyState, ErrorState, Skeleton, useMeta, useToast } from '../components/ui';
import { Field, Section, Slot, Steps } from '../components/bits';
import { fmtMoney } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Gate({ t, lang, tick, onOpenInvoice, onOpenContainer }: {
  t: T; lang: Lang; tick: number; onOpenInvoice: (id: string) => void; onOpenContainer: (id: string) => void;
}) {
  const [rows, setRows] = useState<ContainerSummary[] | null>(null);
  const [error, setError] = useState(false);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<ContainerSummary | null>(null);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<{ number: string; total: number; currency: 'USD' | 'EGP'; id: string } | null>(null);
  const [releasedTo, setReleasedTo] = useState('');
  const [condition, setCondition] = useState<'good' | 'damaged'>('good');
  const [damageNote, setDamageNote] = useState('');
  const [signature, setSignature] = useState('');
  const [staffId, setStaffId] = useState('');
  const toast = useToast();

  useMeta({ title: t('gate.title') + ' — ' + t('app.name'), description: t('gate.sub') });

  useEffect(() => {
    let alive = true;
    setError(false);
    api.containers({ status: 'in_yard', pageSize: 50 })
      .then((r) => { if (alive) setRows(r.containers); })
      .catch(() => { if (alive) { setError(true); setRows([]); } });
    api.staff().then((r) => {
      if (!alive) return;
      const active = r.staff.filter((s) => s.active);
      setStaff(active);
      setStaffId(active[0]?.id ?? '');
    }).catch(() => undefined);
    return () => { alive = false; };
  }, [tick]);

  const filtered = (rows ?? []).filter((c) =>
    !q || c.number.toLowerCase().includes(q.toLowerCase()) || c.customer[lang].includes(q) || c.line[lang].includes(q));

  const submit = async () => {
    if (!picked) return;
    setBusy(true);
    try {
      const res = await api.gateOut(picked.id, {
        staffId,
        releasedTo,
        condition,
        damageNote: damageNote || undefined,
        signatureName: signature || undefined
      });
      setDone({ number: res.container.number, total: res.invoice.total, currency: res.invoice.currency, id: res.container.id });
      toast.push(t('gate.done'));
      setPicked(null);
      setReleasedTo('');
      setDamageNote('');
      setSignature('');
      setCondition('good');
      api.containers({ status: 'in_yard', pageSize: 50 }).then((r) => setRows(r.containers)).catch(() => undefined);
    } catch (err) {
      toast.push(errorText(t, err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const step = done ? 3 : picked ? 2 : 0;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('gate.title')}</h1>
          <p className="pg-page-sub">{t('gate.sub')}</p>
        </div>
      </div>

      <Steps steps={[t('gate.step1'), t('gate.step2'), t('gate.step3')]} current={step} />

      {done && (
        <Section title={t('gate.done')} sub={t('gate.eir')}>
          <div className="pg-callout">
            <span className="pg-mono pg-strong">{done.number}</span> · {t('gate.dueAtGate')}: <strong className="pg-num">{fmtMoney(done.total, done.currency)}</strong>
          </div>
          <div className="pg-actions">
            <button type="button" className="pg-btn pg-btn-primary pg-btn-sm" onClick={() => onOpenInvoice(done.id)}>{t('gate.print')}</button>
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => onOpenContainer(done.id)}>{t('box.title')}</button>
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => setDone(null)}>{t('gate.title')}</button>
          </div>
        </Section>
      )}

      {!picked && !done && (
        <Section title={t('gate.pick')} sub={t('gate.pickHint')}>
          <div className="pg-search">
            <input
              className="pg-input"
              type="search"
              placeholder={t('containers.search')}
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
          {!rows && !error && <Skeleton rows={4} title={false} />}
          {error && <ErrorState message={t('common.error')} onRetry={() => setQ('')} retryLabel={t('common.retry')} />}
          {rows && filtered.length === 0 && <EmptyState title={t('common.empty')} hint={t('gate.pickHint')} />}
          {filtered.length > 0 && (
            <ul className="pg-rows">
              {filtered.map((c) => (
                <li key={c.id}>
                  <button type="button" className="pg-row-btn" onClick={() => setPicked(c)}>
                    <span className="pg-mono pg-strong">{c.number}</span>
                    <span className="pg-muted">{c.size}ft · {c.customer[lang]}</span>
                    <Slot position={c.position} t={t} />
                    <span className="pg-num">{fmtMoney(c.amount, c.currency)}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Section>
      )}

      {picked && (
        <Section title={picked.number} sub={picked.customer[lang]}>
          <form
            className="pg-form"
            onSubmit={(e) => { e.preventDefault(); void submit(); }}
          >
            <p className="pg-callout">
              {t('gate.dueAtGate')}: <strong className="pg-num">{fmtMoney(picked.amount, picked.currency)}</strong>
              {' · '}{picked.days} {t('common.days')}
            </p>
            <Field label={t('gate.receivedBy')}>
              <select className="pg-input" value={staffId} onChange={(e) => setStaffId(e.target.value)} required>
                {staff.map((s) => <option key={s.id} value={s.id}>{s.name[lang]} — {t('position.' + s.position)}</option>)}
              </select>
            </Field>
            <Field label={t('gate.releasedTo')}>
              <input className="pg-input" value={releasedTo} onChange={(e) => setReleasedTo(e.target.value)} required />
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
              <input className="pg-input" value={signature} onChange={(e) => setSignature(e.target.value)} />
            </Field>
            <div className="pg-actions">
              <button className="pg-btn pg-btn-primary" type="submit" disabled={busy}>{busy ? t('common.saving') : t('gate.submit')}</button>
              <button type="button" className="pg-btn" onClick={() => setPicked(null)}>{t('common.cancel')}</button>
            </div>
          </form>
        </Section>
      )}
    </>
  );
}
