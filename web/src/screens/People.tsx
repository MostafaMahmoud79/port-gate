import { useMemo, useState } from 'react';
import { api, ApiError, type Lang, type PayBasis, type PositionOut, type StaffOut } from '../api';
import { errorText } from '../errors';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Section } from '../components/bits';
import { fmtMoney, fmtTime } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

const GROUPS: Array<'vessel' | 'yard' | 'office'> = ['vessel', 'yard', 'office'];

export default function People({ t, lang, tick, canEdit }: {
  t: T; lang: Lang; tick: number; canEdit: boolean;
}) {
  const { data, error, loading, reload } = useAsync<{ staff: StaffOut[]; positions: PositionOut[]; today: { moves: number } }>(() => api.staff(), [tick]);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const toast = useToast();

  useMeta({ title: t('people.title') + ' — ' + t('app.name'), description: t('people.sub') });

  const positions = useMemo(() => data?.positions ?? [], [data]);
  const positionOf = (key: string) => positions.find((p) => p.key === key);

  if (loading && !data) return <Skeleton rows={5} variant="table" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const filtered = data.staff.filter((s) => {
    if (!q) return true;
    const p = positionOf(s.position);
    const hay = [s.name.ar, s.name.en, p?.ar ?? '', p?.en ?? ''].join(' ').toLowerCase();
    return hay.includes(q.toLowerCase());
  });

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('people.title')}</h1>
          <p className="pg-page-sub">{t('people.sub')}</p>
        </div>
        {canEdit && <button type="button" className="pg-btn pg-btn-primary pg-btn-sm" onClick={() => setAdding(true)}>{t('people.add')}</button>}
      </div>

      <div className="pg-card">
        <div className="pg-toolbar">
          <div className="pg-search">
            <input className="pg-input" type="search" placeholder={t('common.search')} value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <span className="pg-hint">{data.staff.length} · {t('people.moves', { n: data.today.moves })}</span>
        </div>
        <div className="pg-table-wrap">
          <table className="pg-table">
            <thead>
              <tr>
                <th scope="col">{t('profile.nameAr')}</th>
                <th scope="col">{t('people.position')}</th>
                <th scope="col">{t('people.shift')}</th>
                <th scope="col">{t('people.pay')}</th>
                <th scope="col">{t('people.today')}</th>
                <th scope="col">{t('people.payToday')}</th>
                <th scope="col">{t('people.lastMove')}</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((s) => {
                const p = positionOf(s.position);
                return (
                  <tr key={s.id}>
                    <td className="pg-strong">
                      {s.name[lang]}
                      {!s.active && <span className="pg-chip pg-chip-rejected">{t('people.inactive')}</span>}
                    </td>
                    <td>
                      {p ? p[lang] : s.position}
                      <span className="pg-cell-sub">{p ? p.group === 'vessel' ? t('group.vessel') : p.group === 'yard' ? t('group.yard') : t('group.office') : ''}</span>
                    </td>
                    <td>{t('shift.' + s.shift)}</td>
                    <td>{t('pay.' + s.payBasis)} · <span className="pg-num">{fmtMoney(s.rate, 'EGP')}</span></td>
                    <td className="pg-num">{s.movesToday}</td>
                    <td className="pg-num">{fmtMoney(s.payToday, 'EGP')}</td>
                    <td className="pg-num">{s.lastMoveAt ? fmtTime(s.lastMoveAt, lang) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      <Section title={t('people.permissions')} sub={t('people.sub')}>
        {GROUPS.map((group) => (
          <div key={group} className="pg-pos-group">
            <h3 className="pg-subtitle">{t('group.' + group)}</h3>
            <ul className="pg-pos-list">
              {positions.filter((p) => p.group === group).map((p) => (
                <li key={p.key} className="pg-pos">
                  <span className="pg-pos-name">{p[lang]}</span>
                  <span className="pg-pos-caps pg-mono">{p.caps.join(' · ')}</span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </Section>

      <Dialog open={adding} onClose={() => setAdding(false)} title={t('people.add')} closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setAdding(false)}>{t('common.cancel')}</button>}>
        <AddPerson
          t={t}
          positions={positions}
          onSubmit={async (body) => {
            try {
              await api.addStaff(body);
              toast.push(t('people.added'));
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

function AddPerson({ t, positions, onSubmit }: {
  t: T; positions: PositionOut[];
  onSubmit: (body: { nameAr: string; nameEn: string; position: string; shift: string; payBasis: PayBasis; rate: number; phone?: string }) => void;
}) {
  const [nameAr, setNameAr] = useState('');
  const [nameEn, setNameEn] = useState('');
  const [position, setPosition] = useState(positions[0]?.key ?? 'tally_clerk');
  const [shift, setShift] = useState('morning');
  const [payBasis, setPayBasis] = useState<PayBasis>('day');
  const [rate, setRate] = useState('550');
  const [phone, setPhone] = useState('');

  return (
    <form className="pg-form" onSubmit={(e) => {
      e.preventDefault();
      onSubmit({ nameAr, nameEn, position, shift, payBasis, rate: Number(rate) || 0, phone: phone || undefined });
    }}>
      <div className="pg-form-2">
        <Field label={t('people.nameAr')}><input className="pg-input" value={nameAr} onChange={(e) => setNameAr(e.target.value)} required /></Field>
        <Field label={t('people.nameEn')}><input className="pg-input" value={nameEn} onChange={(e) => setNameEn(e.target.value)} required /></Field>
      </div>
      <Field label={t('people.position')}>
        <select className="pg-input" value={position} onChange={(e) => setPosition(e.target.value)}>
          {positions.map((p) => <option key={p.key} value={p.key}>{p.ar} — {p.en}</option>)}
        </select>
      </Field>
      <div className="pg-form-2">
        <Field label={t('people.shift')}>
          <select className="pg-input" value={shift} onChange={(e) => setShift(e.target.value)}>
            <option value="morning">{t('shift.morning')}</option>
            <option value="evening">{t('shift.evening')}</option>
            <option value="night">{t('shift.night')}</option>
          </select>
        </Field>
        <Field label={t('people.pay')}>
          <select className="pg-input" value={payBasis} onChange={(e) => setPayBasis(e.target.value as PayBasis)}>
            <option value="day">{t('pay.day')}</option>
            <option value="move">{t('pay.move')}</option>
            <option value="salary">{t('pay.salary')}</option>
          </select>
        </Field>
      </div>
      <div className="pg-form-2">
        <Field label={t('people.rate')}><input className="pg-input pg-input-num" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} /></Field>
        <Field label={t('people.phone')} hint={t('common.optional')}><input className="pg-input pg-input-mono" dir="ltr" value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
      </div>
      <button className="pg-btn pg-btn-primary" type="submit">{t('common.save')}</button>
    </form>
  );
}
