import { useState } from 'react';
import { api, ApiError, type ContainerSummary, type Lang, type ServiceKind, type StaffOut, type Vessel, type VesselStatus } from '../api';
import { errorText } from '../errors';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Money, Section, Slot, StatusChip } from '../components/bits';
import { Files } from '../components/Files';
import { fmtDate, fmtDateTime, fmtMoney, fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const KINDS: ServiceKind[] = ['pilotage', 'towage', 'mooring', 'lashing', 'other'];
const NEXT_STATUS: VesselStatus[] = ['alongside', 'working', 'completed'];

export default function VesselDetail({ t, lang, id, tick, onBack, onOpenContainer, canWrite }: {
  t: T; lang: Lang; id: string; tick: number; onBack: () => void; onOpenContainer: (id: string) => void; canWrite: boolean;
}) {
  const { data, error, loading, reload } = useAsync<{ vessel: Vessel; containers: ContainerSummary[] }>(() => api.vessel(id), [id, tick]);
  const [adding, setAdding] = useState(false);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const toast = useToast();

  useMeta({ title: t('vessels.title') + ' — ' + t('app.name'), description: t('vessels.sub') });

  if (loading && !data) return <Skeleton rows={5} variant="detail" />;
  if (error || !data) return <ErrorState message={t('vessels.notFound')} onRetry={reload} retryLabel={t('common.retry')} />;

  const v = data.vessel;

  const setStatus = async (status: VesselStatus) => {
    try {
      await api.setVesselStatus(v.id, status);
      toast.push(t('common.saved'));
      reload();
    } catch (err) {
      toast.push(errorText(t, err), 'error');
    }
  };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('common.back')}</button>
          <h1 className="pg-page-title pg-mono">{v.name}</h1>
          <p className="pg-page-sub">{v.voyage} · {v.agent[lang]} · {v.callNo}</p>
        </div>
        <span className="pg-chip pg-chip-permitted">{t('vessel.' + v.status)}</span>
      </div>

      <Section title={t('vessels.title')} sub={t('vessels.eta') + ' ' + fmtDate(v.eta, lang)}>
        <dl className="pg-facts">
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessels.berth')}</dt><dd className="pg-fact-value pg-mono">{v.berth || '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessels.eta')}</dt><dd className="pg-fact-value">{fmtDateTime(v.eta, lang)}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessels.ata')}</dt><dd className="pg-fact-value">{v.ata ? fmtDateTime(v.ata, lang) : '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessels.atd')}</dt><dd className="pg-fact-value">{v.atd ? fmtDateTime(v.atd, lang) : '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessels.boxes')}</dt><dd className="pg-fact-value pg-num">{fmtNum(v.containers)}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessels.inYard')}</dt><dd className="pg-fact-value pg-num">{fmtNum(v.inYard)}</dd></div>
        </dl>
        {canWrite && (
          <div className="pg-actions">
            {NEXT_STATUS.filter((s) => s !== v.status).map((s) => (
              <button key={s} type="button" className="pg-btn pg-btn-sm" onClick={() => void setStatus(s)}>
                {t('vessels.setStatus')}: {t('vessel.' + s)}
              </button>
            ))}
          </div>
        )}
      </Section>

      <Section
        title={t('vessels.services')}
        sub={t('vessels.servicesSub')}
        action={canWrite ? (
          <button type="button" className="pg-btn pg-btn-sm" onClick={() => {
            api.staff().then((r) => setStaff(r.staff)).catch(() => undefined);
            setAdding(true);
          }}>{t('vessels.addService')}</button>
        ) : undefined}
      >
        {v.services.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">{t('vessels.serviceKind')}</th>
                  <th scope="col">{t('vessels.provider')}</th>
                  <th scope="col">{t('vessels.qty')}</th>
                  <th scope="col">{t('vessels.price')}</th>
                  <th scope="col">{t('common.amount')}</th>
                </tr>
              </thead>
              <tbody>
                {v.services.map((s) => (
                  <tr key={s.id}>
                    <td>{t('service.' + s.kind)}</td>
                    <td>{s.provider[lang]}</td>
                    <td className="pg-num">{s.qty}</td>
                    <td className="pg-num">{fmtMoney(s.unitPrice, s.currency)}</td>
                    <td className="pg-num">{fmtMoney(s.qty * s.unitPrice, s.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={t('vessels.invoice')} sub={t('vessels.invoiceSub')}>
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th scope="col">{t('invoice.line')}</th>
                <th scope="col">{t('invoice.date')}</th>
                <th scope="col">{t('invoice.qty')}</th>
                <th scope="col">{t('invoice.rate')}</th>
                <th scope="col">{t('invoice.sum')}</th>
              </tr>
            </thead>
            <tbody>
              {v.invoice.lines.map((line) => (
                <tr key={line.label.ar + line.date}>
                  <td>{line.label[lang]}</td>
                  <td className="pg-num">{line.date}</td>
                  <td className="pg-num">{line.qty}</td>
                  <td className="pg-num">{fmtMoney(line.rate, v.invoice.currency)}</td>
                  <td className="pg-num">{fmtMoney(line.amount, v.invoice.currency)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" colSpan={4}>{t('invoice.subtotal')}</th>
                <td className="pg-num"><Money amount={v.invoice.total} currency={v.invoice.currency} /></td>
              </tr>
            </tfoot>
          </table>
        </div>
      </Section>

      <Section title={t('vessels.manifest')} sub={t('vessels.boxes')}>
        {data.containers.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">{t('containers.number')}</th>
                  <th scope="col">{t('containers.size')}</th>
                  <th scope="col">{t('containers.customer')}</th>
                  <th scope="col">{t('containers.position')}</th>
                  <th scope="col">{t('containers.days')}</th>
                  <th scope="col">{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {data.containers.map((c) => (
                  <tr key={c.id}>
                    <td><button type="button" className="pg-link-btn pg-mono" onClick={() => onOpenContainer(c.id)}>{c.number}</button></td>
                    <td className="pg-num">{c.size}ft</td>
                    <td>{c.customer[lang]}</td>
                    <td><Slot position={c.position} t={t} /></td>
                    <td className="pg-num">{c.days}</td>
                    <td><StatusChip status={c.status} t={t} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Files subjectType="vessel" subjectId={v.id} t={t} lang={lang} canWrite={canWrite} />

      <Dialog open={adding} onClose={() => setAdding(false)} title={t('vessels.addService')} closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setAdding(false)}>{t('common.cancel')}</button>}>
        <ServiceForm
          t={t}
          lang={lang}
          staff={staff}
          onSubmit={async (body) => {
            try {
              await api.addService(v.id, body);
              toast.push(t('common.saved'));
              setAdding(false);
              reload();
            } catch (err) {
              toast.push(errorText(t, err), 'error');
            }
          }}
        />
      </Dialog>
    </>
  );
}

function ServiceForm({ t, lang, staff, onSubmit }: {
  t: T; lang: Lang; staff: StaffOut[];
  onSubmit: (body: { kind: ServiceKind; qty: number; unitPrice: number; staffId?: string; note?: string }) => void;
}) {
  const [kind, setKind] = useState<ServiceKind>('pilotage');
  const [qty, setQty] = useState('1');
  const [price, setPrice] = useState('1850');
  const [staffId, setStaffId] = useState('');
  const [note, setNote] = useState('');

  return (
    <form className="pg-form" onSubmit={(e) => {
      e.preventDefault();
      onSubmit({ kind, qty: Number(qty) || 1, unitPrice: Number(price) || 0, staffId: staffId || undefined, note: note || undefined });
    }}>
      <Field label={t('vessels.serviceKind')}>
        <select className="pg-input" value={kind} onChange={(e) => setKind(e.target.value as ServiceKind)}>
          {KINDS.map((k) => <option key={k} value={k}>{t('service.' + k)}</option>)}
        </select>
      </Field>
      <div className="pg-form-2">
        <Field label={t('vessels.qty')}><input className="pg-input pg-input-num" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label={t('vessels.price')}><input className="pg-input pg-input-num" inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} /></Field>
      </div>
      <Field label={t('vessels.provider')}>
        <select className="pg-input" value={staffId} onChange={(e) => setStaffId(e.target.value)}>
          <option value="">{t('common.none')}</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name[lang]} — {t('position.' + s.position)}</option>)}
        </select>
      </Field>
      <Field label={t('box.note')} hint={t('common.optional')}>
        <input className="pg-input" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button className="pg-btn pg-btn-primary" type="submit">{t('common.save')}</button>
    </form>
  );
}
