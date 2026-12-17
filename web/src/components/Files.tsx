// Files against a record: a photo from the phone camera or a document from the
// files app, compressed here before it is sent, shown in place, and openable
// full size. The bytes go to object storage; this panel only handles the record.
import { useEffect, useRef, useState } from 'react';
import { Camera, Download, FileText, Image as ImageIcon, Paperclip, Trash2, Upload } from 'lucide-react';
import { api, type FileRecord } from '../api';
import { useToast } from './ui';
import { Section } from './bits';
import { fmtDateTime } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;
type Subject = 'container' | 'vessel' | 'warehouse' | 'invoice' | 'move';

const KINDS = ['photo', 'bill_of_lading', 'delivery_order', 'customs_release', 'eir', 'invoice', 'damage_report', 'other'] as const;

/** Downscale a phone photo in the browser: 1600 px on the long edge, JPEG. */
async function shrinkImage(file: File, max = 1600, quality = 0.82): Promise<File> {
  if (!file.type.startsWith('image/') || file.type === 'image/gif') return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.size < 900 * 1024) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', quality));
  if (!blob) return file;
  const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
  return new File([blob], name, { type: 'image/jpeg' });
}

export function Files({ subjectType, subjectId, t, lang, canWrite, compact }: {
  subjectType: Subject; subjectId: string; t: T; lang: 'ar' | 'en'; canWrite: boolean; compact?: boolean;
}) {
  const [files, setFiles] = useState<FileRecord[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<(typeof KINDS)[number]>('photo');
  const [open, setOpen] = useState<FileRecord | null>(null);
  const toast = useToast();
  const cameraRef = useRef<HTMLInputElement | null>(null);
  const pickRef = useRef<HTMLInputElement | null>(null);

  const load = () => {
    api.files(subjectType, subjectId)
      .then((r) => setFiles(r.files))
      .catch(() => setFiles([]));
  };
  useEffect(load, [subjectType, subjectId]);

  const send = async (list: File[]) => {
    if (!list.length) return;
    setBusy(true);
    try {
      for (const file of list) {
        if (file.size > 6 * 1024 * 1024 && !file.type.startsWith('image/')) {
          toast.push(t('files.tooBig'), 'error');
          continue;
        }
        const prepared = await shrinkImage(file);
        if (prepared.size > 6 * 1024 * 1024) {
          toast.push(t('files.tooBig'), 'error');
          continue;
        }
        await api.uploadFile(subjectType, subjectId, kind, prepared);
      }
      toast.push(t('files.uploaded'));
      load();
    } catch (e) {
      const message = e instanceof Error ? e.message : '';
      toast.push(message || t('files.failed'), 'error');
    } finally {
      setBusy(false);
      if (cameraRef.current) cameraRef.current.value = '';
      if (pickRef.current) pickRef.current.value = '';
    }
  };

  const remove = async (file: FileRecord) => {
    setBusy(true);
    try {
      await api.deleteFile(file.id);
      toast.push(t('files.removed'));
      load();
    } catch {
      toast.push(t('files.failed'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const photos = (files ?? []).filter((f) => f.kind === 'photo' || f.mimeType.startsWith('image/'));
  const docs = (files ?? []).filter((f) => !photos.includes(f));

  return (
    <Section
      title={t('files.title')}
      sub={t('files.sub')}
      icon={<Paperclip size={16} strokeWidth={2} aria-hidden />}
      action={files ? <span className="pg-chip">{files.length}</span> : null}
    >
      {canWrite && (
        <div className="pg-files-bar">
          <label className="pg-field pg-files-kind">
            <span className="pg-label">{t('files.kind')}</span>
            <select className="pg-input" value={kind} onChange={(e) => setKind(e.target.value as (typeof KINDS)[number])}>
              {KINDS.map((k) => <option key={k} value={k}>{t('fileKind.' + k)}</option>)}
            </select>
          </label>
          <div className="pg-files-actions">
            <button type="button" className="pg-btn pg-btn-sm" disabled={busy} onClick={() => cameraRef.current?.click()}>
              <Camera size={15} strokeWidth={2} aria-hidden /> {t('files.camera')}
            </button>
            <button type="button" className="pg-btn pg-btn-sm" disabled={busy} onClick={() => pickRef.current?.click()}>
              <Upload size={15} strokeWidth={2} aria-hidden /> {t('files.pick')}
            </button>
          </div>
          <input ref={cameraRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => void send(Array.from(e.target.files ?? []))} />
          <input ref={pickRef} type="file" accept="image/*,application/pdf" multiple hidden onChange={(e) => void send(Array.from(e.target.files ?? []))} />
        </div>
      )}

      {files === null ? <p className="pg-hint">{t('common.loading')}</p> : null}
      {files && files.length === 0 ? <p className="pg-hint">{t('files.empty')}</p> : null}

      {photos.length > 0 && (
        <div className="pg-photos">
          {photos.map((f) => (
            <button key={f.id} type="button" className="pg-photo" onClick={() => setOpen(f)}>
              <img src={'/api/files/' + f.id} alt={f.filename} loading="lazy" />
              <span className="pg-photo-meta">{f.uploadedBy}</span>
            </button>
          ))}
        </div>
      )}

      {docs.length > 0 && (
        <ul className="pg-files">
          {docs.map((f) => (
            <li key={f.id} className="pg-file">
              <span className="pg-file-icon" aria-hidden>
                {f.mimeType === 'application/pdf' ? <FileText size={16} strokeWidth={2} /> : <ImageIcon size={16} strokeWidth={2} />}
              </span>
              <span className="pg-file-main">
                <a className="pg-file-name" href={'/api/files/' + f.id} target="_blank" rel="noreferrer">{f.filename}</a>
                <span className="pg-cell-sub">
                  {t('fileKind.' + f.kind)} · {Math.max(1, Math.round(f.byteSize / 1024))} KB · {f.uploadedBy} · {fmtDateTime(f.at, lang)}
                </span>
              </span>
              <a className="pg-icon-btn" href={'/api/files/' + f.id} target="_blank" rel="noreferrer" aria-label={t('files.open')}>
                <Download size={15} strokeWidth={2} aria-hidden />
              </a>
              {canWrite && (
                <button type="button" className="pg-icon-btn" disabled={busy} onClick={() => void remove(f)} aria-label={t('files.remove')}>
                  <Trash2 size={15} strokeWidth={2} aria-hidden />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="pg-lightbox" role="dialog" aria-modal="true" onClick={() => setOpen(null)}>
          <img src={'/api/files/' + open.id} alt={open.filename} />
          <div className="pg-lightbox-bar">
            <span>{open.filename} · {open.uploadedBy}</span>
            <a className="pg-btn pg-btn-sm" href={'/api/files/' + open.id} target="_blank" rel="noreferrer">{t('files.open')}</a>
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => setOpen(null)}>{t('common.close')}</button>
          </div>
        </div>
      )}
    </Section>
  );
}
