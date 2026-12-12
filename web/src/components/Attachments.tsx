import { useRef, useState } from 'react';
import { api, ApiError, Attachment, Booking } from '../api';
import Dialog from './Dialog';

type T = (k: string, v?: Record<string, string | number>) => string;

const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const MAX_BYTES = 8 * 1024 * 1024;
const MAX_FILES = 5;

const fmtSize = (bytes: number) =>
  bytes >= 1024 * 1024 ? (bytes / (1024 * 1024)).toFixed(1) + ' MB' : Math.max(1, Math.round(bytes / 1024)) + ' KB';

export default function Attachments({ t, booking, stage, onChanged, readOnly }: {
  t: T;
  booking: Booking;
  stage: 'document' | 'evidence';
  onChanged: (b: Booking) => void;
  readOnly?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [viewing, setViewing] = useState<Attachment | null>(null);

  const items = (booking.attachments || []).filter((a) => a.stage === stage);

  const send = async (list: FileList | File[]) => {
    const files = Array.from(list);
    if (files.length === 0) return;
    setError('');
    if (files.length > MAX_FILES) { setError(t('attach.errMany')); return; }
    const badType = files.find((f) => !ACCEPT.includes(f.type));
    if (badType) { setError(t('attach.errType') + ': ' + badType.name); return; }
    const badSize = files.find((f) => f.size > MAX_BYTES);
    if (badSize) { setError(t('attach.errSize') + ': ' + badSize.name); return; }
    setBusy(true);
    try {
      const r = await api.upload(booking.id, files, stage);
      onChanged(r.booking);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'unsupported_type') setError(t('attach.errType') + (e.filename ? ': ' + e.filename : ''));
      else if (e instanceof ApiError && e.code === 'file_too_large') setError(t('attach.errSize'));
      else if (e instanceof ApiError && e.code === 'too_many_files') setError(t('attach.errMany'));
      else setError(t('attach.errGeneral'));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  const remove = async (a: Attachment) => {
    setBusy(true);
    setError('');
    try {
      await api.removeAttachment(a.id);
      onChanged({ ...booking, attachments: booking.attachments.filter((x) => x.id !== a.id) });
    } catch {
      setError(t('attach.errGeneral'));
    } finally {
      setBusy(false);
    }
  };

  const title = stage === 'document' ? t('attach.docs') : t('attach.evidence');
  const hint = stage === 'document' ? t('attach.docsHint') : t('attach.evidenceHint');

  return (
    <div className="pg-attach">
      <div className="pg-attach-head">
        <div>
          <div className="pg-attach-title">{title}</div>
          <div className="pg-attach-hint">{hint}</div>
        </div>
        <span className="pg-attach-count">{t('attach.count', { n: items.length })}</span>
      </div>

      {items.length > 0 && (
        <div className="pg-attach-grid">
          {items.map((a) => (
            <div className="pg-tile" key={a.id}>
              <button
                type="button"
                className="pg-tile-thumb pg-tile-thumb-btn"
                onClick={() => setViewing(a)}
                aria-label={t('attach.view') + ' ' + a.filename}
              >
                {a.mimeType.startsWith('image/') ? (
                  <img src={'/api/files/' + a.id} alt={a.filename} loading="lazy" />
                ) : (
                  <span className="pg-tile-pdf">PDF</span>
                )}
              </button>
              <div className="pg-tile-body">
                <div className="pg-tile-name" title={a.filename}>{a.filename}</div>
                <div className="pg-tile-meta" dir="ltr">{fmtSize(a.size)}</div>
              </div>
              <div className="pg-tile-actions">
                <a className="pg-tile-link" href={'/api/files/' + a.id} target="_blank" rel="noreferrer">{t('attach.open')}</a>
                {!readOnly && (
                  <button type="button" className="pg-tile-remove" disabled={busy} onClick={() => remove(a)}>
                    {t('attach.remove')}
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {readOnly ? (
        <div className="pg-hint" style={{ marginTop: 10 }}>{t('attach.locked')}</div>
      ) : (
        <label
          className={'pg-drop' + (dragging ? ' pg-drop-active' : '') + (busy ? ' pg-drop-busy' : '')}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) send(e.dataTransfer.files); }}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf"
            onChange={(e) => e.target.files && send(e.target.files)}
            disabled={busy}
          />
          <span className="pg-drop-icon" aria-hidden>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M12 16V4m0 0L8 8m4-4 4 4" /><path d="M4 16v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
            </svg>
          </span>
          <span className="pg-drop-text">{busy ? t('attach.uploading') : t('attach.drop')}</span>
          <span className="pg-drop-limits">{t('attach.limits')}</span>
        </label>
      )}

      {error && <div className="pg-error" style={{ marginTop: 8 }}>{error}</div>}

      <Dialog
        open={!!viewing}
        onClose={() => setViewing(null)}
        title={viewing ? viewing.filename : ''}
        description={viewing ? fmtSize(viewing.size) + ' · ' + viewing.mimeType : undefined}
        closeLabel={t('common.close')}
        wide
        footer={viewing ? (
          <>
            <a className="pg-btn" href={'/api/files/' + viewing.id} target="_blank" rel="noreferrer">{t('attach.open')}</a>
            <button type="button" className="pg-btn" onClick={() => setViewing(null)}>{t('common.close')}</button>
          </>
        ) : null}
      >
        {viewing && (
          viewing.mimeType.startsWith('image/') ? (
            <img className="pg-viewer-img" src={'/api/files/' + viewing.id} alt={viewing.filename} />
          ) : (
            <object className="pg-viewer-pdf" data={'/api/files/' + viewing.id} type="application/pdf" aria-label={viewing.filename}>
              <p className="pg-hint">{t('attach.openHint')}</p>
            </object>
          )
        )}
      </Dialog>
    </div>
  );
}
