import { useEffect, useState } from 'react';
import { api, AuditChain, Booking, Lang } from '../api';
import { useMeta, useToast } from '../components/ui';
import Dialog from '../components/Dialog';
import { readCache, writeCache } from '../cache';
import { bi, fmtNum, fmtTime } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function Supervisor({ t, lang, tick, bump }: { t: T; lang: Lang; tick: number; bump: () => void }) {
  const [rows, setRows] = useState<Booking[]>(() => readCache<Booking[]>('exceptions') ?? []);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [chain, setChain] = useState<AuditChain | null>(null);
  const [active, setActive] = useState<Booking | null>(null);
  const [rejecting, setRejecting] = useState<Booking | null>(null);
  const [rejectReason, setRejectReason] = useState('overweight');
  const [rejectNote, setRejectNote] = useState('');
  const toast = useToast();

  useMeta({ title: t('sup.title') + ' — ' + t('app.name'), description: t('sup.count', { n: rows.length }) });

  useEffect(() => {
    api.audit(1).then((r) => setChain(r.chain)).catch(() => setChain(null));
  }, [tick]);

  useEffect(() => {
    setLoading(true);
    api.exceptions()
      .then((r) => { setRows(r.exceptions); writeCache('exceptions', r.exceptions); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [tick]);

  // One tap on the card approves. A refusal needs a reason, so it opens the
  // small sheet and sends the reason together with the optional note.
  const approveNow = async (b: Booking) => {
    setBusyId(b.id);
    try {
      await api.decide(b.id, 'approve', '');
      setRows((r) => r.filter((x) => x.id !== b.id));
      setActive(null);
      toast.push(t('toast.decided'));
      bump();
    } catch {
      toast.push(t('common.error'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const rejectNow = async () => {
    if (!rejecting) return;
    const note = [t('reason.' + rejectReason), rejectNote.trim()].filter(Boolean).join(' — ');
    setBusyId(rejecting.id);
    try {
      await api.decide(rejecting.id, 'reject', note);
      setRows((r) => r.filter((x) => x.id !== rejecting.id));
      setRejecting(null);
      setRejectNote('');
      setActive(null);
      toast.push(t('toast.decided'));
      bump();
    } catch {
      toast.push(t('common.error'), 'error');
    } finally {
      setBusyId(null);
    }
  };

  const decide = async (b: Booking, decision: 'approve' | 'reject') => {
    const note = (notes[b.id] || '').trim();
    if (decision === 'reject' && !note) {
      setError({ ...error, [b.id]: t('sup.noteRequired') });
      return;
    }
    setBusyId(b.id);
    try {
      await api.decide(b.id, decision, note);
      setRows((r) => r.filter((x) => x.id !== b.id));
      setActive(null);
      toast.push(t('toast.decided'));
      bump();
    } catch {
      setError({ ...error, [b.id]: t('common.error') });
    } finally {
      setBusyId(null);
    }
  };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('sup.title')}</h1>
          <p className="pg-page-sub">{t('sup.count', { n: rows.length })}</p>
        </div>
        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          {chain && (
            <span
              className={'pg-chip ' + (chain.ok ? 'pg-chip-permitted' : 'pg-chip-rejected')}
              title={t('audit.chain') + ' · ' + t('audit.hash') + ': ' + String(chain.head).slice(0, 16) + '…'}
            >
              {chain.ok ? t('audit.chainOk', { n: chain.count }) : t('audit.chainBroken', { n: chain.brokenAt ?? 0 })}
            </span>
          )}
          <button className="pg-btn pg-btn-sm" onClick={bump}>{t('common.refresh')}</button>
        </div>
      </div>

      {loading && rows.length === 0 && <div className="pg-card"><div className="pg-empty">{t('common.loading')}</div></div>}
      {!loading && rows.length === 0 && <div className="pg-card"><div className="pg-empty">{t('sup.empty')}</div></div>}

      {rows.map((b) => {
        const ci = b.checkin;
        const weightCheck = ci?.checks.find((c) => c.key === 'weight');
        const plateCheck = ci?.checks.find((c) => c.key === 'plate');
        const containerCheck = ci?.checks.find((c) => c.key === 'container');
        const timingCheck = ci?.checks.find((c) => c.key === 'window' || (c.key as string) === 'timing');
        return (
          <div className="pg-exc" key={b.id}>
            <div className="pg-exc-head">
              <span className="pg-booking-ref">{b.ref}</span>
              <span className="pg-mono">{b.plate}</span>
              <span className="pg-muted">{bi(b.company, lang)}</span>
              {ci?.reason && <span className="pg-chip pg-chip-exception">{t('reason.' + ci.reason)}</span>}
              <span style={{ flex: 1 }} />
              <span className="pg-cell-sub">{t('col.arrival')} <span className="pg-mono">{fmtTime(b.expectedArrival)}</span></span>
            </div>
            {b.attachments && b.attachments.length > 0 && (
              <div className="pg-exc-evidence">
                {b.attachments.slice(0, 4).map((a) => (
                  <a key={a.id} href={'/api/files/' + a.id} target="_blank" rel="noreferrer" className="pg-evidence-thumb" title={a.filename}>
                    {a.mimeType.startsWith('image/')
                      ? <img src={'/api/files/' + a.id} alt={a.filename} loading="lazy" />
                      : <span className="pg-tile-pdf">PDF</span>}
                  </a>
                ))}
              </div>
            )}
            <div className="pg-exc-quick">
              <button
                type="button"
                className="pg-btn pg-btn-ok pg-btn-tap"
                disabled={busyId === b.id}
                onClick={() => approveNow(b)}
              >
                {t('sup.approve')}
              </button>
              <button
                type="button"
                className="pg-btn pg-btn-danger pg-btn-tap"
                disabled={busyId === b.id}
                onClick={() => { setRejecting(b); setRejectReason('overweight'); setRejectNote(''); }}
              >
                {t('sup.reject')}
              </button>
            </div>
            <div className="pg-exc-body">
              <div className="pg-variance">
                {plateCheck && (
                  <div className="pg-variance-row" data-bad={!plateCheck.ok}>
                    <span>{t('check.plate')}</span>
                    <span className="pg-variance-values">
                      <span><i>{t('variance.expected')}</i> <b className="pg-mono">{String(plateCheck.expected)}</b></span>
                      <span><i>{t('variance.actual')}</i> <b className="pg-mono">{String(plateCheck.actual || '—')}</b></span>
                    </span>
                  </div>
                )}
                {containerCheck && (
                  <div className="pg-variance-row" data-bad={!containerCheck.ok}>
                    <span>{t('check.container')}</span>
                    <span className="pg-variance-values">
                      <span><i>{t('variance.expected')}</i> <b className="pg-mono">{String(containerCheck.expected)}</b></span>
                      <span><i>{t('variance.actual')}</i> <b className="pg-mono">{String(containerCheck.actual || '—')}</b></span>
                    </span>
                  </div>
                )}
                {weightCheck && (
                  <div className="pg-variance-row" data-bad={!weightCheck.ok}>
                    <span>{t('check.weight')}</span>
                    <span className="pg-variance-values">
                      <span><i>{t('variance.expected')}</i> <b className="pg-num">{fmtNum(Number(weightCheck.expected))}</b></span>
                      <span>
                        <i>{t('variance.actual')}</i> <b className="pg-num">{weightCheck.actual != null ? fmtNum(Number(weightCheck.actual)) : '—'}</b>
                        {weightCheck.diffPct != null && <em> ({(weightCheck.diffPct * 100).toFixed(1)}%)</em>}
                      </span>
                    </span>
                  </div>
                )}
                {timingCheck && (
                  <div className="pg-variance-row" data-bad={!timingCheck.ok}>
                    <span>{t('check.timing')}</span>
                    <span className="pg-num">
                      {timingCheck.lateMin != null && timingCheck.lateMin > 0
                        ? t('check.late', { n: timingCheck.lateMin })
                        : t('check.ontime')}
                    </span>
                  </div>
                )}
              </div>

              <div className="pg-exc-decision">
                <div className="pg-audit">
                  <div className="pg-audit-title">{t('audit.title')}</div>
                  <div className="pg-audit-row"><span>{t('audit.raisedBy')}</span><b>{ci?.raisedBy || '—'}</b></div>
                  <div className="pg-audit-row"><span>{t('audit.reason')}</span><b>{ci?.reason ? t('reason.' + ci.reason) : '—'}</b></div>
                  <div className="pg-audit-row"><span>{t('audit.decision')}</span><b>{ci?.decision ? t('audit.' + ci.decision) : t('audit.pending')}</b></div>
                </div>
                <button type="button" className="pg-btn pg-btn-primary" onClick={() => setActive(b)}>
                  {t('sup.open')}
                </button>
              </div>
            </div>
          </div>
        );
      })}

      <Dialog
        open={!!rejecting}
        onClose={() => setRejecting(null)}
        title={t('sup.rejectTitle')}
        description={rejecting ? rejecting.ref + ' · ' + rejecting.plate + ' · ' + bi(rejecting.company, lang) : undefined}
        closeLabel={t('common.close')}
        footer={
          <>
            <button type="button" className="pg-btn" onClick={() => setRejecting(null)}>{t('common.cancel')}</button>
            <button type="button" className="pg-btn pg-btn-danger pg-btn-tap" disabled={!!busyId} onClick={rejectNow}>
              {t('sup.rejectConfirm')}
            </button>
          </>
        }
      >
        <div className="pg-field">
          <span className="pg-label" id="rej-reason">{t('sup.rejectReason')}</span>
          <div className="pg-chips" role="group" aria-labelledby="rej-reason">
            {(['overweight', 'plate_mismatch', 'container_mismatch', 'driver_mismatch', 'outside_window', 'missing_doc'] as const).map((r) => (
              <button
                key={r}
                type="button"
                className="pg-chip-btn"
                aria-pressed={rejectReason === r}
                onClick={() => setRejectReason(r)}
              >
                {t('reason.' + r)}
              </button>
            ))}
          </div>
        </div>
        <div className="pg-field" style={{ marginTop: 12 }}>
          <label className="pg-label" htmlFor="rej-note">{t('sup.note')}</label>
          <textarea
            id="rej-note"
            className="pg-input"
            rows={2}
            placeholder={t('sup.noteHint')}
            value={rejectNote}
            onChange={(e) => setRejectNote(e.target.value)}
          />
        </div>
      </Dialog>

      <Dialog
        open={!!active}
        onClose={() => setActive(null)}
        title={active ? t('sup.detailTitle', { ref: active.ref }) : ''}
        description={active ? bi(active.company, lang) + ' · ' + active.plate : undefined}
        closeLabel={t('common.close')}
        wide
        footer={active ? (
          <>
            <button type="button" className="pg-btn" onClick={() => setActive(null)}>{t('common.cancel')}</button>
            <button type="button" className="pg-btn pg-btn-danger" disabled={busyId === active.id}
              onClick={() => decide(active, 'reject')}>{t('sup.reject')}</button>
            <button type="button" className="pg-btn pg-btn-ok pg-btn-tap" disabled={busyId === active.id}
              onClick={() => approveNow(active)}>{t('sup.approve')}</button>
          </>
        ) : null}
      >
        {active && (() => {
          const ci = active.checkin;
          const rows = (ci?.checks || []).filter((c) => !c.ok);
          return (
            <div style={{ display: 'grid', gap: 14 }}>
              <div>
                <h3 className="pg-subtitle" style={{ marginTop: 0 }}>{t('sup.failedChecks')}</h3>
                {rows.length === 0 && <p className="pg-hint">{t('sup.noFailed')}</p>}
                {rows.map((c) => (
                  <div className="pg-variance-row" data-bad="true" key={c.key}>
                    <span>{t('check.' + c.key)}</span>
                    <span className="pg-variance-values">
                      <span><i>{t('variance.expected')}</i> <b className="pg-mono">{String(c.expected)}</b></span>
                      <span><i>{t('variance.actual')}</i> <b className="pg-mono">{String(c.actual ?? '—')}</b></span>
                    </span>
                  </div>
                ))}
              </div>

              <div>
                <h3 className="pg-subtitle">{t('sup.evidence')}</h3>
                {active.attachments && active.attachments.length > 0 ? (
                  <div className="pg-evidence-strip">
                    {active.attachments.map((a) => (
                      <a key={a.id} href={'/api/files/' + a.id} target="_blank" rel="noreferrer" className="pg-evidence-thumb" title={a.filename}>
                        {a.mimeType.startsWith('image/')
                          ? <img src={'/api/files/' + a.id} alt={a.filename} />
                          : <span className="pg-tile-pdf">PDF</span>}
                      </a>
                    ))}
                  </div>
                ) : <p className="pg-hint">{t('sup.noEvidence')}</p>}
              </div>

              <div>
                <h3 className="pg-subtitle">{t('audit.title')}</h3>
                <div className="pg-audit">
                  <div className="pg-audit-row"><span>{t('audit.raisedBy')}</span><b>{ci?.raisedBy || '—'}</b></div>
                  <div className="pg-audit-row"><span>{t('audit.raisedAt')}</span><b className="pg-mono">{ci?.raisedAt ? fmtTime(ci.raisedAt) : '—'}</b></div>
                  <div className="pg-audit-row"><span>{t('audit.reason')}</span><b>{ci?.reason ? t('reason.' + ci.reason) : '—'}</b></div>
                  <div className="pg-audit-row"><span>{t('audit.decision')}</span><b>{ci?.decision ? t('audit.' + ci.decision) : t('audit.pending')}</b></div>
                  <div className="pg-audit-row"><span>{t('audit.decidedBy')}</span><b>{ci?.decidedBy || '—'}</b></div>
                  <div className="pg-audit-row"><span>{t('audit.decidedAt')}</span><b className="pg-mono">{ci?.decidedAt ? fmtTime(ci.decidedAt) : '—'}</b></div>
                </div>
              </div>

              <div className="pg-field">
                <label className="pg-label" htmlFor={'modal-note-' + active.id}>{t('sup.note')}</label>
                <textarea
                  id={'modal-note-' + active.id}
                  className="pg-input"
                  rows={3}
                  placeholder={t('sup.noteHint')}
                  value={notes[active.id] || ''}
                  onChange={(e) => setNotes({ ...notes, [active.id]: e.target.value })}
                />
                {error[active.id] && <div className="pg-error" role="alert">{error[active.id]}</div>}
              </div>
            </div>
          );
        })()}
      </Dialog>
    </>
  );
}
