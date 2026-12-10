import { useCallback, useEffect, useState } from 'react';
import { api, ApiError, CustomsDetail, CustomsSummary, Lang } from '../api';
import { bi, fmtTime } from '../i18n';
import Tabs from '../components/Tabs';
import { EmptyState, ErrorState, Skeleton, useMeta, useToast } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

const FILTERS = ['all', 'pending', 'held', 'released'] as const;

export default function Customs({ t, lang, tick, bump }: { t: T; lang: Lang; tick: number; bump: () => void }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('all');
  const [files, setFiles] = useState<CustomsSummary[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [openRef, setOpenRef] = useState<string | null>(null);
  const [detail, setDetail] = useState<CustomsDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();

  useMeta({ title: t('customs.title') + ' — ' + t('app.name'), description: t('customs.sub') });

  const loadList = useCallback(() => {
    setLoading(true);
    setError(false);
    api.customs({ status: filter === 'all' ? '' : filter })
      .then((r) => { setFiles(r.files); setCounts(r.counts); setLoading(false); })
      .catch(() => { setError(true); setLoading(false); });
  }, [filter]);

  useEffect(loadList, [loadList, tick]);

  const loadDetail = useCallback((ref: string) => {
    api.customsFile(ref).then(setDetail).catch(() => setDetail(null));
  }, []);

  useEffect(() => {
    if (!openRef) { setDetail(null); return; }
    loadDetail(openRef);
  }, [openRef, loadDetail, tick]);

  const receive = async (key: string) => {
    if (!openRef) return;
    setBusy(true);
    try {
      const r = await api.receiveDoc(openRef, key);
      setDetail((d) => (d ? { ...d, file: r.file, standing: r.standing } : d));
      toast.push(t('customs.docReceived', { doc: t('doc.' + key) }));
      loadList();
      bump();
    } catch (e) {
      toast.push((e as ApiError)?.code === 'already_received' ? t('customs.alreadyReceived') : t('common.error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const release = async () => {
    if (!openRef) return;
    setBusy(true);
    try {
      const r = await api.releaseCustoms(openRef);
      setDetail((d) => (d ? { ...d, file: r.file, summary: r.summary, standing: r.standing } : d));
      toast.push(t('customs.releasedToast', { ref: openRef }));
      loadList();
      bump();
    } catch (e) {
      toast.push((e as ApiError)?.code === 'file_not_ready' ? t('customs.notReady') : t('common.error'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const openFile = files.find((f) => f.ref === openRef) || null;
  const shown = detail?.summary || openFile;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('customs.title')}</h1>
          <p className="pg-page-sub">{t('customs.sub')}</p>
        </div>
        <button className="pg-btn pg-btn-sm" onClick={loadList}>{t('common.refresh')}</button>
      </div>

      <div className="pg-filters" role="group" aria-label={t('customs.status')} style={{ marginBottom: 12 }}>
        {FILTERS.map((f) => (
          <button key={f} type="button" className="pg-filter" aria-pressed={filter === f} onClick={() => setFilter(f)}>
            {f === 'all' ? t('bookings.all') : t('customs.state.' + f)} ({counts[f] ?? 0})
          </button>
        ))}
      </div>

      {loading && files.length === 0 && <Skeleton rows={5} />}
      {error && (
        <div className="pg-card"><div className="pg-card-body">
          <ErrorState message={t('common.error')} onRetry={loadList} retryLabel={t('common.retry')} />
        </div></div>
      )}
      {!loading && !error && files.length === 0 && (
        <div className="pg-card"><div className="pg-card-body"><EmptyState title={t('customs.empty')} hint={t('customs.emptyHint')} /></div></div>
      )}

      {files.length > 0 && (
        <div className="pg-customs">
          <div className="pg-card pg-customs-list" style={{ margin: 0 }}>
            <ul className="pg-filelist">
              {files.map((f) => (
                <li key={f.ref}>
                  <button
                    type="button"
                    className={'pg-filerow' + (openRef === f.ref ? ' pg-filerow-active' : '')}
                    aria-pressed={openRef === f.ref}
                    onClick={() => setOpenRef(f.ref)}
                  >
                    <span className="pg-filerow-main">
                      <b className="pg-mono">{f.ref}</b>
                      <span className="pg-muted">{bi(f.importer, lang)}</span>
                    </span>
                    <span className="pg-filerow-meta">
                      <span className="pg-mono" dir="ltr">{f.declarationNo}</span>
                      <span className={'pg-chip pg-chip-customs-' + f.releaseStatus}>{t('customs.state.' + f.releaseStatus)}</span>
                    </span>
                    {f.standing.missingDocs.length > 0 && (
                      <span className="pg-filerow-warn">{t('customs.missingCount', { n: f.standing.missingDocs.length })}</span>
                    )}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="pg-card pg-customs-detail" style={{ margin: 0 }}>
            {!shown && <div className="pg-card-body"><EmptyState title={t('customs.pick')} /></div>}
            {shown && detail && (
              <div className="pg-card-body">
                <div className="pg-customs-head">
                  <div>
                    <h2 className="pg-card-title">{t('customs.file')} <span className="pg-mono">{shown.ref}</span></h2>
                    <p className="pg-hint">{bi(shown.company, lang)} · {shown.plate}</p>
                  </div>
                  <span className={'pg-chip pg-chip-customs-' + shown.releaseStatus}>{t('customs.state.' + shown.releaseStatus)}</span>
                </div>

                <dl className="pg-deflist">
                  <div><dt>{t('customs.declaration')}</dt><dd className="pg-mono" dir="ltr">{detail.file.declarationNo}</dd></div>
                  <div><dt>{t('customs.ucr')}</dt><dd className="pg-mono" dir="ltr">{detail.file.ucr}</dd></div>
                  <div><dt>{t('customs.importer')}</dt><dd>{bi(detail.file.importer, lang)}</dd></div>
                  <div><dt>{t('customs.broker')}</dt><dd>{bi(detail.file.broker, lang)}</dd></div>
                  <div><dt>{t('customs.hs')}</dt><dd><span className="pg-mono" dir="ltr">{detail.file.hs.code}</span> · {bi(detail.file.hs, lang)}</dd></div>
                  <div><dt>{t('customs.releasedAt')}</dt><dd className="pg-mono">{detail.file.releasedAt ? fmtTime(detail.file.releasedAt) : '—'}</dd></div>
                </dl>

                <div className={'pg-standing pg-standing-' + (detail.standing.blocked ? 'blocked' : detail.standing.released ? 'released' : 'pending')}>
                  <div className="pg-standing-label">{t('customs.where')}</div>
                  <div className="pg-standing-value">
                    {detail.standing.released
                      ? t('customs.allDone')
                      : t('customs.atStep', { step: t('step.' + detail.standing.current) })}
                  </div>
                  <div className="pg-standing-next">
                    {detail.standing.missingDocs.length > 0
                      ? t('customs.missingList', { list: detail.standing.missingDocs.map((d) => t('doc.' + d)).join('، ') })
                      : detail.standing.released
                        ? t('customs.releaseNote')
                        : t('customs.readyToRelease')}
                  </div>
                </div>

                <Tabs
                  id="customs"
                  label={t('customs.file')}
                  tabs={[
                    {
                      id: 'documents',
                      label: t('customs.documents'),
                      content: (
                        <ul className="pg-checklist">
                                          {detail.file.documents.map((d) => (
                                            <li key={d.key} className={d.received ? 'pg-check-done' : 'pg-check-open'}>
                                              <span className="pg-check-mark" aria-hidden>{d.received ? '✓' : '○'}</span>
                                              <span className="pg-check-label">{t('doc.' + d.key)}</span>
                                              <span className="pg-check-state">
                                                {d.received ? t('customs.received') + (d.receivedAt ? ' · ' + fmtTime(d.receivedAt) : '') : t('customs.outstanding')}
                                              </span>
                                              {!d.received && (
                                                <button type="button" className="pg-btn pg-btn-sm" disabled={busy} onClick={() => receive(d.key)}>
                                                  {t('customs.markReceived')}
                                                </button>
                                              )}
                                            </li>
                                          ))}
                                        </ul>
                      )
                    },
                    {
                      id: 'steps',
                      label: t('customs.steps'),
                      content: (
                        <ol className="pg-chain">
                                          {detail.file.steps.map((s) => (
                                            <li key={s.key} className={'pg-chain-step pg-chain-' + s.state}>
                                              <span className="pg-chain-dot" aria-hidden />
                                              <span className="pg-chain-label">{t('step.' + s.key)}</span>
                                              <span className="pg-chain-state">{t('customs.stepState.' + s.state)}</span>
                                              <span className="pg-chain-at pg-mono">{s.at ? fmtTime(s.at) : '—'}</span>
                                            </li>
                                          ))}
                                        </ol>
                      )
                    },
                    {
                      id: 'decisions',
                      label: t('customs.decisions'),
                      content: (
                        <>
                        {detail.file.amendments.length > 0 && (
                                          <>
                                            <h3 className="pg-subtitle">{t('customs.amendments')}</h3>
                                            <ul className="pg-notes">
                                              {detail.file.amendments.map((a, i) => (
                                                <li key={i}>
                                                  <b className="pg-mono" dir="ltr">{a.field}</b> · {a.from} → {a.to}
                                                  <span className="pg-hint"> — {a.reason}</span>
                                                  <span className="pg-mono pg-muted"> · {fmtTime(a.at)} · {a.by}</span>
                                                </li>
                                              ))}
                                            </ul>
                                          </>
                                        )}
                        
                                        
                        {detail.file.rejections.length > 0 && (
                                          <>
                                            <h3 className="pg-subtitle">{t('customs.rejections')}</h3>
                                            <ul className="pg-notes pg-notes-danger">
                                              {detail.file.rejections.map((r, i) => (
                                                <li key={i}>
                                                  <b>{t('customs.rejectionReason.' + r.reason)}</b> — {r.note}
                                                  <span className="pg-mono pg-muted"> · {fmtTime(r.at)}</span>
                                                  {r.resolvedAt && <span className="pg-chip pg-chip-permitted"> {t('customs.resolved')}</span>}
                                                </li>
                                              ))}
                                            </ul>
                                          </>
                                        )}
                        
                        </>
                      )
                    }
                  ]}
                />

                <div className="pg-actions" style={{ marginTop: 16 }}>
                  {detail.standing.released ? (
                    <span className="pg-chip pg-chip-customs-released">{t('customs.releaseNote')}</span>
                  ) : (
                    <>
                      <button
                        type="button"
                        className="pg-btn pg-btn-primary"
                        disabled={busy || !detail.standing.canRelease}
                        onClick={release}
                        title={detail.standing.canRelease ? t('customs.releaseHint') : t('customs.notReady')}
                      >
                        {t('customs.release')}
                      </button>
                      {!detail.standing.canRelease && <span className="pg-hint">{t('customs.notReady')}</span>}
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}
