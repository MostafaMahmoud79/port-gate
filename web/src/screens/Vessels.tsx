import { useState } from 'react';
import { api, ApiError, type Lang, type Vessel } from '../api';
import { errorText } from '../errors';
import { EmptyState, ErrorState, Skeleton, useAsync, useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { Field, Section } from '../components/bits';
import { Flag } from '../components/Flag';
import { fmtDate, fmtMoney, fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Vessels({ t, lang, tick, onOpen, canWrite }: {
  t: T; lang: Lang; tick: number; onOpen: (id: string) => void; canWrite: boolean;
}) {
  const { data, error, loading, reload } = useAsync<{ vessels: Vessel[] }>(() => api.vessels(), [tick]);
  const [adding, setAdding] = useState(false);
  const toast = useToast();
  useMeta({ title: t('vessels.title') + ' — ' + t('app.name'), description: t('vessels.sub') });

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('vessels.title')}</h1>
          <p className="pg-page-sub">{t('vessels.sub')}</p>
        </div>
        {canWrite && <button type="button" className="pg-btn pg-btn-primary pg-btn-sm" onClick={() => setAdding(true)}>{t('vessels.register')}</button>}
      </div>

      {data.vessels.length === 0 && <Section title={t('vessels.title')}><EmptyState title={t('vessels.empty')} /></Section>}

      <div className="pg-cards">
        {data.vessels.map((v) => (
          <button key={v.id} type="button" className="pg-tile" onClick={() => onOpen(v.id)}>
            <div className="pg-tile-body">
              <div className="pg-tile-name pg-mono">{v.name}</div>
              <div className="pg-tile-meta pg-flag-row">
                <Flag code={v.flagCode} size={16} title={v.flag[lang]} />
                {v.flag[lang]}{v.originCountry.en ? ' · ' + t('vessel.from') + ' ' + v.originCountry[lang] : ''} · {v.voyage}
              </div>
              <div className="pg-tile-meta">
                {t('vessels.eta')}: {fmtDate(v.eta, lang)} · {t('vessels.berth')}: {v.berth || '—'}
              </div>
            </div>
            <div className="pg-tile-actions">
              <span className={'pg-chip pg-chip-' + (v.status === 'working' || v.status === 'alongside' ? 'permitted' : v.status === 'completed' ? 'checked' : 'pending')}>
                {t('vessel.' + v.status)}
              </span>
              <span className="pg-num">{fmtNum(v.containers)} {t('nav.containers')}</span>
              <span className="pg-num pg-strong">{fmtMoney(v.invoice.total, v.invoice.currency)}</span>
            </div>
          </button>
        ))}
      </div>

      <Dialog open={adding} onClose={() => setAdding(false)} title={t('vessels.register')} closeLabel={t('common.close')}
        footer={<button type="button" className="pg-btn" onClick={() => setAdding(false)}>{t('common.cancel')}</button>}>
        <RegisterForm
          t={t}
          onSubmit={async (body) => {
            try {
              await api.createVessel(body);
              toast.push(t('vessels.saved'));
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

function RegisterForm({ t, onSubmit }: { t: T; onSubmit: (body: { name: string; voyage: string; agent: string; berth: string; eta: string }) => void }) {
  const [name, setName] = useState('');
  const [voyage, setVoyage] = useState('');
  const [agent, setAgent] = useState('');
  const [berth, setBerth] = useState('B1');
  const [eta, setEta] = useState(() => new Date().toISOString().slice(0, 16));
  return (
    <form className="pg-form" onSubmit={(e) => { e.preventDefault(); onSubmit({ name, voyage, agent, berth, eta: new Date(eta).toISOString() }); }}>
      <Field label={t('vessels.name')}><input className="pg-input" value={name} onChange={(e) => setName(e.target.value)} required /></Field>
      <Field label={t('vessels.voyage')}><input className="pg-input pg-input-mono" value={voyage} onChange={(e) => setVoyage(e.target.value)} required /></Field>
      <Field label={t('vessels.agent')}><input className="pg-input" value={agent} onChange={(e) => setAgent(e.target.value)} required /></Field>
      <div className="pg-form-2">
        <Field label={t('vessels.berth')}><input className="pg-input pg-input-mono" value={berth} onChange={(e) => setBerth(e.target.value)} /></Field>
        <Field label={t('vessels.eta')}><input className="pg-input" type="datetime-local" value={eta} onChange={(e) => setEta(e.target.value)} required /></Field>
      </div>
      <button className="pg-btn pg-btn-primary" type="submit">{t('common.save')}</button>
    </form>
  );
}
