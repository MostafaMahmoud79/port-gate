import { useState } from 'react';
import { api, ApiError, type Lang, type StaffOut, type WarehouseDetail, type WarehouseRow } from '../api';
import { errorText } from '../errors';
import { EmptyState, ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Kpi, Section } from '../components/bits';
import { Files } from '../components/Files';
import { fmtDate, fmtDateTime, fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

/** The warehouses: what each one holds, who answers for it, and every load in
 *  and out recorded against the person who did it. */
export function Warehouses({ t, lang, tick, onOpen, canEdit }: {
  t: T; lang: Lang; tick: number; onOpen: (id: string) => void; canEdit: boolean;
}) {
  const { data, error, loading, reload } = useAsync(() => api.warehouses(), [tick]);
  const [adding, setAdding] = useState(false);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const toast = useToast();

  useMeta({ title: t('wh.title') + ' — ' + t('app.name'), description: t('wh.sub') });

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('wh.title')}</h1>
          <p className="pg-page-sub">{t('wh.sub')}</p>
        </div>
        {canEdit && (
          <button type="button" className="pg-btn pg-btn-primary pg-btn-sm" onClick={() => {
            api.staff().then((r) => setStaff(r.staff)).catch(() => undefined);
            setAdding(true);
          }}>{t('wh.add')}</button>
        )}
      </div>

      <div className="pg-kpis">
        <Kpi label={t('wh.count')} value={data.totals.count} />
        <Kpi label={t('wh.used')} value={data.totals.used} unit="m³" />
        <Kpi label={t('wh.capacity')} value={data.totals.capacity} unit="m³" />
        <Kpi label={t('wh.occupancy')} value={data.totals.percent} unit="%" tone={data.totals.percent > 85 ? 'warn' : undefined} />
      </div>

      {data.warehouses.length === 0 ? <Section title={t('wh.title')}><EmptyState title={t('common.empty')} /></Section> : (
        <div className="pg-cards">
          {data.warehouses.map((w) => (
            <button key={w.id} type="button" className="pg-tile" onClick={() => onOpen(w.id)}>
              <div className="pg-tile-body">
                <div className="pg-tile-name">{w.name[lang]}</div>
                <div className="pg-tile-meta">{w.zone[lang]}</div>
                <div className="pg-tile-meta">
                  {fmtNum(w.areaM2)} m² · {fmtNum(w.capacityM3)} m³
                </div>
                <div className="pg-tile-meta">
                  {t('wh.goods')}: {fmtNum(w.items)}
                </div>
                <div className="pg-occ-row" style={{ marginBlockStart: 6 }}>
                  <span className="pg-occ-name">{w.percent}%</span>
                  <span className="pg-occ-track"><span className="pg-occ-fill" style={{ width: Math.max(2, w.percent) + '%' }} /></span>
                  <span className="pg-occ-value pg-num">{fmtNum(w.free)} m³</span>
                </div>
              </div>
              <div className="pg-tile-actions">
                <span className="pg-cell-sub">{t('wh.manager')}</span>
                <span>{w.manager ? w.manager.name[lang] : '—'}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      <Dialog open={adding} onClose={() => setAdding(false)} title={t('wh.add')} closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setAdding(false)}>{t('common.cancel')}</button>}>
        <AddWarehouse
          t={t}
          lang={lang}
          staff={staff}
          onSubmit={async (body) => {
            try {
              await api.createWarehouse(body);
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

export function WarehouseFile({ t, lang, id, tick, onBack, canWrite }: {
  t: T; lang: Lang; id: string; tick: number; onBack: () => void; canWrite: boolean;
}) {
  const { data, error, loading, reload } = useAsync<WarehouseDetail>(() => api.warehouse(id), [id, tick]);
  const [moving, setMoving] = useState<'in' | 'out' | null>(null);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const toast = useToast();

  useMeta({ title: t('wh.title') + ' — ' + t('app.name'), description: t('wh.sub') });

  if (loading && !data) return <Skeleton rows={5} variant="detail" />;
  if (error || !data) return <ErrorState message={t('wh.notFound')} onRetry={reload} retryLabel={t('common.retry')} />;

  const w = data.warehouse;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('common.back')}</button>
          <h1 className="pg-page-title">{w.name[lang]}</h1>
          <p className="pg-page-sub">{w.zone[lang]} · {w.manager ? w.manager.name[lang] : '—'}</p>
        </div>
        {canWrite && (
          <div className="pg-actions">
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => {
              api.staff().then((r) => setStaff(r.staff.filter((s) => s.active))).catch(() => undefined);
              setMoving('in');
            }}>{t('wh.moveIn')}</button>
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => {
              api.staff().then((r) => setStaff(r.staff.filter((s) => s.active))).catch(() => undefined);
              setMoving('out');
            }}>{t('wh.moveOut')}</button>
          </div>
        )}
      </div>

      <div className="pg-kpis">
        <Kpi label={t('wh.capacity')} value={w.capacityM3} unit="m³" />
        <Kpi label={t('wh.used')} value={w.used} unit="m³" />
        <Kpi label={t('wh.free')} value={w.free} unit="m³" tone={w.percent > 85 ? 'warn' : 'ok'} />
        <Kpi label={t('wh.occupancy')} value={w.percent} unit="%" />
      </div>

      <Section title={t('wh.contents')} sub={t('wh.contentsSub')}>
        {data.contents.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">{t('wh.goods')}</th>
                  <th scope="col">{t('wh.qty')}</th>
                  <th scope="col">{t('wh.volume')}</th>
                  <th scope="col">{t('containers.customer')}</th>
                  <th scope="col">{t('wh.inAt')}</th>
                </tr>
              </thead>
              <tbody>
                {data.contents.map((item) => (
                  <tr key={item.id}>
                    <td className="pg-strong">{item.description[lang]}</td>
                    <td className="pg-num">{fmtNum(item.qty)} {item.unit[lang]}</td>
                    <td className="pg-num">{fmtNum(item.volumeM3)} m³</td>
                    <td>{item.customer[lang]}</td>
                    <td className="pg-num">{fmtDate(item.inAt, lang)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section title={t('wh.history')} sub={t('wh.historySub')}>
        {data.moves.length === 0 ? <p className="pg-hint">{t('common.empty')}</p> : (
          <ol className="pg-timeline">
            {data.moves.map((m) => (
              <li key={m.id} className="pg-timeline-item">
                <span className="pg-timeline-dot" aria-hidden>{m.kind === 'in' ? '↓' : '↑'}</span>
                <div>
                  <div className="pg-timeline-title">
                    {m.kind === 'in' ? t('wh.moveIn') : t('wh.moveOut')} · <span className="pg-mono">{m.docNo}</span>
                  </div>
                  <div className="pg-timeline-meta">
                    {m.description[lang]} · {fmtNum(m.qty)} · {fmtNum(m.volumeM3)} m³ · {m.staffName[lang]}
                  </div>
                  <div className="pg-cell-sub">{fmtDateTime(m.at, lang)} · {m.customer[lang]}</div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </Section>

      <Dialog open={moving !== null} onClose={() => setMoving(null)} title={moving === 'in' ? t('wh.moveIn') : t('wh.moveOut')} closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setMoving(null)}>{t('common.cancel')}</button>}>
        <Files subjectType="warehouse" subjectId={w.id} t={t} lang={lang} canWrite={canWrite} />

        {moving && (
          <MoveForm
            t={t}
            lang={lang}
            kind={moving}
            staff={staff}
            items={data.contents}
            onSubmit={async (body) => {
              try {
                await api.warehouseMove(w.id, body);
                toast.push(t('common.saved'));
                setMoving(null);
                reload();
              } catch (err) {
                toast.push(errorText(t, err), 'error');
              }
            }}
          />
        )}
      </Dialog>
    </>
  );
}

function AddWarehouse({ t, lang, staff, onSubmit }: {
  t: T; lang: Lang; staff: StaffOut[];
  onSubmit: (body: { nameAr: string; nameEn: string; zoneAr: string; areaM2: number; capacityM3: number; managerStaffId?: string }) => void;
}) {
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [zoneAr, setZoneAr] = useState('');
  const [area, setArea] = useState('2000');
  const [capacity, setCapacity] = useState('8000');
  const [manager, setManager] = useState('');
  return (
    <form className="pg-form" onSubmit={(e) => {
      e.preventDefault();
      onSubmit({ nameAr, nameEn, zoneAr, areaM2: Number(area) || 0, capacityM3: Number(capacity) || 0, managerStaffId: manager || undefined });
    }}>
      <div className="pg-form-2">
        <Field label={t('profile.nameAr')}><input className="pg-input" value={nameAr} onChange={(e) => setNameAr(e.target.value)} required /></Field>
        <Field label={t('profile.nameEn')}><input className="pg-input" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required /></Field>
      </div>
      <Field label={t('wh.zone')}><input className="pg-input" value={zoneAr} onChange={(e) => setZoneAr(e.target.value)} /></Field>
      <div className="pg-form-2">
        <Field label={t('wh.area')}><input className="pg-input pg-input-num" inputMode="numeric" value={area} onChange={(e) => setArea(e.target.value)} /></Field>
        <Field label={t('wh.capacity')}><input className="pg-input pg-input-num" inputMode="numeric" value={capacity} onChange={(e) => setCapacity(e.target.value)} /></Field>
      </div>
      <Field label={t('wh.manager')}>
        <select className="pg-input" value={manager} onChange={(e) => setManager(e.target.value)}>
          <option value="">{t('common.none')}</option>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name[lang]} — {t('position.' + s.position)}</option>)}
        </select>
      </Field>
      <button className="pg-btn pg-btn-primary" type="submit">{t('common.save')}</button>
    </form>
  );
}

function MoveForm({ t, lang, kind, staff, items, onSubmit }: {
  t: T; lang: Lang; kind: 'in' | 'out'; staff: StaffOut[];
  items: { id: string; description: { ar: string; en: string } }[];
  onSubmit: (body: { kind: 'in' | 'out'; docNo: string; description: string; qty: number; volumeM3: number; customer?: string; staffId: string; itemId?: string }) => void;
}) {
  const [docNo, setDocNo] = useState('');
  const [itemId, setItemId] = useState(items[0]?.id ?? '');
  const [description, setDescription] = useState(kind === 'out' && items[0] ? items[0].description.ar : '');
  const [qty, setQty] = useState('10');
  const [volume, setVolume] = useState('30');
  const [customer, setCustomer] = useState('');
  const [staffId, setStaffId] = useState(staff[0]?.id ?? '');

  return (
    <form className="pg-form" onSubmit={(e) => {
      e.preventDefault();
      onSubmit({
        kind,
        docNo,
        description,
        qty: Number(qty) || 0,
        volumeM3: Number(volume) || 0,
        customer: customer || undefined,
        staffId,
        itemId: kind === 'out' ? itemId : undefined
      });
    }}>
      <Field label={t('wh.doc')}><input className="pg-input pg-input-mono" value={docNo} onChange={(e) => setDocNo(e.target.value)} required placeholder="DOC-00000" /></Field>
      {kind === 'out' ? (
        <Field label={t('wh.goods')}>
          <select className="pg-input" value={itemId} onChange={(e) => setItemId(e.target.value)}>
            {items.map((item) => <option key={item.id} value={item.id}>{item.description[lang]}</option>)}
          </select>
        </Field>
      ) : (
        <Field label={t('wh.goods')}><input className="pg-input" value={description} onChange={(e) => setDescription(e.target.value)} required /></Field>
      )}
      <div className="pg-form-2">
        <Field label={t('wh.qty')}><input className="pg-input pg-input-num" inputMode="decimal" value={qty} onChange={(e) => setQty(e.target.value)} /></Field>
        <Field label={t('wh.volume')}><input className="pg-input pg-input-num" inputMode="decimal" value={volume} onChange={(e) => setVolume(e.target.value)} /></Field>
      </div>
      {kind === 'in' && (
        <Field label={t('containers.customer')} hint={t('common.optional')}>
          <input className="pg-input" value={customer} onChange={(e) => setCustomer(e.target.value)} />
        </Field>
      )}
      <Field label={t('box.pickStaff')}>
        <select className="pg-input" value={staffId} onChange={(e) => setStaffId(e.target.value)} required>
          {staff.map((s) => <option key={s.id} value={s.id}>{s.name[lang]} — {t('position.' + s.position)}</option>)}
        </select>
      </Field>
      <button className="pg-btn pg-btn-primary" type="submit">{t('common.save')}</button>
    </form>
  );
}
