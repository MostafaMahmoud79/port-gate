import { useEffect, useState } from 'react';
import { api, type Lang, type PlanSuggestion, type StaffOut } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import { Kpi, Section } from '../components/bits';
import { Progress } from '../components/Charts';
import { errorText } from '../errors';

type T = (k: string, v?: Record<string, string | number>) => string;

const POSITION_LABEL = (key: string) => 'position.' + key;

/** Where the next boxes should go, and why. The yard states its reasons rather
 *  than a bare coordinate, so a planner can disagree with it. */
export default function Plan({ t, lang, tick, canWrite, onBack, onPlaced }: {
  t: T;
  lang: Lang;
  tick: number;
  canWrite: boolean;
  onBack: () => void;
  onPlaced: () => void;
}) {
  const { data, error, loading, reload } = useAsync(() => api.plan(), [tick]);
  const [staff, setStaff] = useState<StaffOut[]>([]);
  const [who, setWho] = useState('');
  const [busy, setBusy] = useState('');
  const toast = useToast();

  useMeta({ title: t('plan.title') + ' — ' + t('app.name'), description: t('plan.sub') });

  useEffect(() => {
    api.staff().then((r) => {
      const active = r.staff.filter((s) => s.active);
      setStaff(active);
      setWho((w) => w || (active[0]?.id ?? ''));
    }).catch(() => setStaff([]));
  }, []);

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  const used = data.occupancy.reduce((s, b) => s + b.used, 0);
  const capacity = data.occupancy.reduce((s, b) => s + b.capacity, 0);

  const place = async (s: PlanSuggestion) => {
    if (!who) return;
    setBusy(s.containerId);
    try {
      await api.move(s.containerId, {
        staffId: who, block: s.position.block, row: s.position.row, tier: s.position.tier,
        note: t('plan.movedNote')
      });
      toast.push(t('plan.placed', { no: s.number, pos: s.position.block + '-' + s.position.row + '-' + s.position.tier }));
      onPlaced();
      reload();
    } catch (err) {
      toast.push(errorText(t, err), 'error');
    } finally {
      setBusy('');
    }
  };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <button type="button" className="pg-link-btn" onClick={onBack}>← {t('common.back')}</button>
          <h1 className="pg-page-title">{t('plan.title')}</h1>
          <p className="pg-page-sub">{t('plan.sub')}</p>
        </div>
      </div>

      <div className="pg-kpis">
        <Kpi label={t('plan.used')} value={String(used)} hint={t('plan.ofCapacity', { n: capacity })} />
        <Kpi label={t('plan.waiting')} value={String(data.waiting)} tone={data.waiting > 0 ? 'warn' : undefined} />
        <Kpi label={t('plan.free')} value={String(capacity - used)} />
      </div>

      <Section title={t('plan.blocks')} sub={t('plan.blocksSub')}>
        <div className="pg-plan-blocks">
          {data.occupancy.map((b) => (
            <Progress
              key={b.block}
              value={b.used}
              max={b.capacity}
              label={t('plan.block') + ' ' + b.block}
              hint={[t('plan.forty', { n: b.forty }), b.dg > 0 ? t('plan.dgCount', { n: b.dg }) : ''].filter(Boolean).join(' · ')}
            />
          ))}
        </div>
      </Section>

      <Section title={t('plan.suggestions')} sub={t('plan.suggestionsSub')}>
        {data.suggestions.length === 0 ? (
          <p className="pg-hint">{t('plan.none')}</p>
        ) : (
          <>
            {canWrite && (
              <div className="pg-inline-actions pg-inline-actions-start">
                <label className="pg-muted" htmlFor="plan-who">{t('plan.who')}</label>
                <select id="plan-who" className="pg-input pg-input-narrow" value={who} onChange={(e) => setWho(e.target.value)}>
                  {staff.map((s) => <option key={s.id} value={s.id}>{s.name[lang]} — {t(POSITION_LABEL(s.position))}</option>)}
                </select>
              </div>
            )}
            <ul className="pg-rows">
              {data.suggestions.map((s) => (
                <li key={s.containerId} className="pg-money-item">
                  <div className="pg-money-body">
                    <div className="pg-money-top">
                      <span className="pg-mono pg-strong">{s.number}</span>
                      <span className="pg-chip pg-chip-checked_in pg-mono">
                        {s.position.block}-{s.position.row}-{s.position.tier}
                      </span>
                    </div>
                    <div className="pg-money-line pg-muted">
                      <span>{s.size}ft</span>
                      <span>{s.line[lang]}</span>
                      {s.dg && <span>{t('containers.dg')}</span>}
                      {s.condition === 'damaged' && <span>{t('containers.damaged')}</span>}
                    </div>
                    <div className="pg-money-line pg-muted">
                      <span>{s.reasons.map((r) => t('plan.reason.' + r)).join(' · ')}</span>
                    </div>
                    {canWrite && (
                      <div className="pg-inline-actions">
                        <button type="button" className="pg-btn pg-btn-sm pg-btn-primary" disabled={!who || busy === s.containerId} onClick={() => place(s)}>
                          {t('plan.place')}
                        </button>
                      </div>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Section>
    </>
  );
}
