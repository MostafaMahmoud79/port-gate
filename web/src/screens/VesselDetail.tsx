import { useState } from 'react';
import { api, ApiError, type ContainerSummary, type Lang, type ServiceKind, type StaffOut, type Vessel, type VesselStatus } from '../api';
import { errorText } from '../errors';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Kpi, Money, Section, Slot, StatusChip } from '../components/bits';
import { Flag } from '../components/Flag';
import { Progress } from '../components/Charts';
import { Files } from '../components/Files';
import { fmtDate, fmtDateTime, fmtMoney, fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const BEARINGS: { ar: string; en: string }[] = [
  { ar: 'شمال', en: 'N' }, { ar: 'شمال شرق', en: 'NE' }, { ar: 'شرق', en: 'E' }, { ar: 'جنوب شرق', en: 'SE' },
  { ar: 'جنوب', en: 'S' }, { ar: 'جنوب غرب', en: 'SW' }, { ar: 'غرب', en: 'W' }, { ar: 'شمال غرب', en: 'NW' }
];
const bearingName = (deg: number, lang: Lang) => (BEARINGS[Math.round(((deg % 360) + 360) % 360 / 45) % 8] ?? BEARINGS[0])![lang];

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
          <p className="pg-page-sub">{v.voyage} · {v.flag[lang]} · {v.agent[lang]} · {v.callNo}</p>
        </div>
        <div className="pg-head-chips">
          <span className="pg-chip pg-chip-permitted">{t('vessel.' + v.status)}</span>
          {v.simulated && v.status === 'expected' ? <span className="pg-chip pg-chip-warn">{t('map.simulated')}</span> : null}
        </div>
      </div>

      <Section title={t('vessel.cargoTitle')} sub={t('vessel.cargoSub2')}>
        <div className="pg-kpis pg-kpis-3">
          {v.cargo.byTrade.filter((x) => x.trade !== 'transshipment').map((x) => (
            <Kpi
              key={x.trade}
              label={t('trade.' + x.trade)}
              value={x.count}
              hint={fmtMoney(x.value, v.cargo.currency) + (x.waiting ? ' · ' + t('vessel.waiting') + ' ' + x.waiting : '')}
              tone={x.trade === 'export' ? 'ok' : undefined}
            />
          ))}
          <Kpi label={t('vessel.totalValue')} value={fmtMoney(v.cargo.total.value, v.cargo.currency)} hint={fmtNum(v.cargo.total.tonnes) + ' ' + t('vessel.tonnes')} />
        </div>
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th scope="col">{t('vessel.commodity')}</th>
                <th scope="col">{t('vessel.boxesShort')}</th>
                <th scope="col">{t('vessel.tonnes')}</th>
                <th scope="col">{t('vessel.value')}</th>
              </tr>
            </thead>
            <tbody>
              {v.cargo.byCommodity.map((c) => (
                <tr key={c.commodity}>
                  <td>{t('commodity.' + c.commodity)}</td>
                  <td className="pg-num">{fmtNum(c.count)}</td>
                  <td className="pg-num">{fmtNum(c.tonnes)}</td>
                  <td className="pg-num">{fmtMoney(c.value, v.cargo.currency)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="pg-prog-stack">
          <Progress
            value={v.breakdown.movesDone}
            max={Math.max(1, v.breakdown.movesPlanned)}
            label={t('vessel.movesPlanned')}
            unit={t('vessel.movesShort')}
            hint={t('vessel.movesDone') + ': ' + fmtNum(v.breakdown.movesDone) + ' / ' + fmtNum(v.breakdown.movesPlanned)}
          />
          <Progress
            value={v.cargo.byTrade.find((x) => x.trade === 'import')?.count ?? 0}
            max={Math.max(1, v.cargo.total.count)}
            label={t('vessel.importVsExport')}
            unit={t('vessel.boxesShort')}
            hint={t('trade.import') + ' ' + fmtNum(v.cargo.byTrade.find((x) => x.trade === 'import')?.count ?? 0)
              + ' · ' + t('trade.export') + ' ' + fmtNum(v.cargo.byTrade.find((x) => x.trade === 'export')?.count ?? 0)}
          />
        </div>
        <div className="pg-chips" style={{ marginBlockStart: 10 }}>
          {v.cargo.bySizeClass.filter((x) => x.count > 0).map((x) => (
            <span key={x.sizeClass} className="pg-chip">
              {t('sizeClass.' + x.sizeClass)} · {fmtNum(x.count)} · {fmtMoney(x.value, v.cargo.currency)}
            </span>
          ))}
        </div>
      </Section>

      <Section title={t('vessel.geography')} sub={t('vessel.geographySub')}>
        <dl className="pg-facts">
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.fromCountry')}</dt><dd className="pg-fact-value"><span className="pg-flag-row"><Flag code={v.flagCode} size={16} title={v.flag[lang]} />{v.originCountry[lang]}</span></dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.loadingPort')}</dt><dd className="pg-fact-value">{v.origin[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.toCountry')}</dt><dd className="pg-fact-value">{v.destCountry[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.dischargePort')}</dt><dd className="pg-fact-value">{v.nextPort[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.transit')}</dt><dd className="pg-fact-value">{v.transitCountries.length ? v.transitCountries.join(' · ') : '—'}</dd></div>
        </dl>
      </Section>

      <Section title={t('vessel.identity')} sub={t('vessel.identitySub')}>
        <dl className="pg-facts">
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.imo')}</dt><dd className="pg-fact-value pg-mono">{v.imo || '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.mmsi')}</dt><dd className="pg-fact-value pg-mono">{v.mmsi || '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.callSign')}</dt><dd className="pg-fact-value pg-mono">{v.callSign || '—'}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.flag')}</dt><dd className="pg-fact-value">{v.flag[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.type')}</dt><dd className="pg-fact-value">{v.type[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.gt')}</dt><dd className="pg-fact-value pg-num">{fmtNum(v.gt)}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.dwt')}</dt><dd className="pg-fact-value pg-num">{fmtNum(v.dwt)}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.draft')}</dt><dd className="pg-fact-value pg-num">{v.draftM} m</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.owner')}</dt><dd className="pg-fact-value">{v.owner[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.operator')}</dt><dd className="pg-fact-value">{v.operator[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.agent')}</dt><dd className="pg-fact-value">{v.agent[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.voyage')}</dt><dd className="pg-fact-value pg-mono">{v.voyage}</dd></div>
        </dl>
      </Section>

      <Section title={t('vessel.origin')} sub={t('vessel.nextPort')}>
        <dl className="pg-facts">
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.origin')}</dt><dd className="pg-fact-value">{v.origin[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.lastPort')}</dt><dd className="pg-fact-value">{v.lastPort[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.nextPort')}</dt><dd className="pg-fact-value">{v.nextPort[lang]}</dd></div>
          <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.berth')}</dt><dd className="pg-fact-value pg-mono">{v.berth || '—'}</dd></div>
        </dl>
      </Section>

      <Section title={t('vessel.position')} sub={t('vessel.positionSub')}>
        <div className="pg-vessel-track">
          <div className="pg-vessel-compass" aria-hidden>
            <span style={{ transform: 'rotate(' + v.headingDeg + 'deg)' }}>▲</span>
          </div>
          <dl className="pg-facts pg-facts-2">
            <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.heading')}</dt><dd className="pg-fact-value pg-num">{v.headingDeg}° · {bearingName(v.headingDeg, lang)}</dd></div>
            <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.distance')}</dt><dd className="pg-fact-value pg-num">{v.distanceNm > 0 ? fmtNum(v.distanceNm) + ' ' + t('map.nm') : t('map.arriving')}</dd></div>
            <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.speed')}</dt><dd className="pg-fact-value pg-num">{v.speedKn} kn</dd></div>
            <div className="pg-fact"><dt className="pg-fact-label">{t('vessel.eta')}</dt><dd className="pg-fact-value">{fmtDateTime(v.eta, lang)}</dd></div>
          </dl>
        </div>
        {v.status === 'expected' && v.simulated ? <p className="pg-hint">{t('map.inboundNote')}</p> : null}
      </Section>

      <Section title={t('vessel.cargo')} sub={t('vessel.cargoSub')}>
        <div className="pg-kpis pg-kpis-3">
          {v.breakdown.bySize.map((x) => (
            <Kpi key={x.size} label={x.size + ' ft'} value={x.count} />
          ))}
          {v.breakdown.byTrade.map((x) => (
            <Kpi key={x.trade} label={t('trade.' + x.trade)} value={x.count} />
          ))}
        </div>
        <div className="pg-kpis pg-kpis-3">
          <Kpi label={t('vessel.dg')} value={v.breakdown.dg} tone={v.breakdown.dg > 0 ? 'warn' : undefined} />
          <Kpi label={t('vessel.reefer')} value={v.breakdown.reefer} />
          <Kpi label={t('vessel.damaged')} value={v.breakdown.damaged} tone={v.breakdown.damaged > 0 ? 'warn' : undefined} />
          <Kpi label={t('vessel.movesPlanned')} value={v.breakdown.movesPlanned} />
          <Kpi label={t('vessel.movesDone')} value={v.breakdown.movesDone} />
          <Kpi label={t('vessels.inYard')} value={v.inYard} />
        </div>
      </Section>

      <Section title={t('vessel.boxes')} sub={t('vessel.boxesSub')}>
        {v.boxList.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
          <ul className="pg-rows">
            {v.boxList.map((c) => (
              <li key={c.id}>
                <button type="button" className="pg-row-btn" onClick={() => onOpenContainer(c.id)}>
                  <span className="pg-mono pg-strong">{c.number}</span>
                  <span className="pg-muted">{c.size}ft · {t('trade.' + c.trade)}</span>
                  <Slot position={c.position} t={t} />
                  {c.dg ? <span className="pg-chip pg-chip-dg">{t('vessel.dg')}</span> : null}
                  <StatusChip status={c.status} t={t} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Section>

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
