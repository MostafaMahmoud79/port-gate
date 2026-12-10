import { useMemo, useRef, useState } from 'react';
import { api, ImportFile, ImportPreview, Lang } from '../api';
import { useMeta, useToast } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

const MAX_ROWS = 500;

// The sheet is read in the page so a big file never travels to the server,
// but the rules that decide what is valid live on the server: the preview and
// the commit both run the same checks the API runs for any other caller.
async function readSheet(file: File): Promise<ImportFile> {
  const XLSX = await import('xlsx');
  const isCsv = /\.csv$/i.test(file.name);
  const wb = isCsv
    ? XLSX.read(await file.text(), { type: 'string', raw: false })
    : XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const name = wb.SheetNames[0];
  if (!name) return { headers: [], rows: [] };
  const grid = XLSX.utils.sheet_to_json<any[]>(wb.Sheets[name], {
    header: 1, raw: true, defval: '', blankrows: false
  });
  const cell = (v: unknown) => {
    if (v == null) return '';
    if (v instanceof Date) return v.toISOString();
    return String(v);
  };
  const headers = (grid[0] || []).map(cell);
  const rows = grid.slice(1).map((r) => (Array.isArray(r) ? r.map(cell) : []));
  return { headers, rows };
}

const fmtWhen = (iso: string | null, lang: Lang) => {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(lang === 'ar' ? 'ar-EG' : 'en-GB', {
    day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit'
  });
};

export default function Import({ t, lang, bump, onGoBookings }: {
  t: T; lang: Lang; bump: () => void; onGoBookings: () => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const toast = useToast();
  const [fileName, setFileName] = useState('');
  const [busy, setBusy] = useState<'idle' | 'parsing' | 'checking' | 'committing'>('idle');
  const [file, setFile] = useState<ImportFile | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [failure, setFailure] = useState<{ code: string; missing?: string[] } | null>(null);
  const [created, setCreated] = useState<string[] | null>(null);
  const [skipped, setSkipped] = useState(0);

  useMeta({ title: t('import.title') + ' — ' + t('app.name'), description: t('import.sub') });

  const importable = useMemo(
    () => (preview ? preview.summary.ok + preview.summary.warn : 0),
    [preview]
  );

  const reset = () => {
    setFile(null); setPreview(null); setFailure(null); setCreated(null);
    setFileName(''); setSkipped(0);
    if (inputRef.current) inputRef.current.value = '';
  };

  const onPick = async (picked: File | undefined) => {
    if (!picked) return;
    reset();
    setFileName(picked.name);
    setBusy('parsing');
    let parsed: ImportFile;
    try {
      parsed = await readSheet(picked);
    } catch {
      setBusy('idle');
      setFailure({ code: 'unreadable' });
      return;
    }
    if (parsed.rows.length > MAX_ROWS) {
      setBusy('idle');
      setFailure({ code: 'too_many_rows', missing: [String(MAX_ROWS)] });
      return;
    }
    setBusy('checking');
    try {
      const result = await api.importPreview(parsed);
      setFile(parsed);
      setPreview(result);
    } catch (e: any) {
      setFailure({ code: e?.code || 'network', missing: e?.missing });
    } finally {
      setBusy('idle');
    }
  };

  const commit = async () => {
    if (!file) return;
    setBusy('committing');
    try {
      const result = await api.importCommit(file);
      setCreated(result.created);
      setSkipped(result.skipped);
      setPreview(null);
      bump();
      toast.push(t('import.done', { n: result.created.length }), 'ok');
    } catch (e: any) {
      setFailure({ code: e?.code || 'network', missing: e?.missing });
    } finally {
      setBusy('idle');
    }
  };

  const reason = (code: string, value?: string | number) => {
    const known = t('import.r.' + code);
    return known === 'import.r.' + code ? code : known.replace('{value}', String(value ?? ''));
  };

  const missingLabel = (fields: string[]) => fields
    .map((f) => (t('col.' + f) === 'col.' + f ? f : t('col.' + f)))
    .join(' · ');

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('import.title')}</h1>
          <p className="pg-page-sub">{t('import.sub')}</p>
        </div>
        <a className="pg-btn pg-btn-sm" href="/samples/bookings-import-template.csv" download>
          {t('import.template')}
        </a>
      </div>

      {created && (
        <div className="pg-card pg-import-done">
          <div className="pg-card-body">
            <h2 className="pg-card-title">{t('import.done', { n: created.length })}</h2>
            <p className="pg-page-sub">
              {skipped > 0 ? t('import.skipped', { n: skipped }) : t('import.allGood')}
            </p>
            <div className="pg-import-refs">
              {created.map((ref) => (
                <code key={ref} className="pg-import-col">{ref}</code>
              ))}
            </div>
            <div className="pg-import-actions">
              <button type="button" className="pg-btn pg-btn-primary" onClick={onGoBookings}>
                {t('import.openBookings')}
              </button>
              <button type="button" className="pg-btn" onClick={reset}>{t('import.another')}</button>
            </div>
          </div>
        </div>
      )}

      {!created && (
        <div className="pg-card">
          <div className="pg-card-body">
            <input
              ref={inputRef}
              id="import-file"
              className="pg-import-input"
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => onPick(e.target.files?.[0])}
            />
            <label className="pg-import-drop" htmlFor="import-file">
              <span className="pg-import-drop-title">{t('import.drop')}</span>
              <span className="pg-import-drop-hint">{t('import.formats', { n: MAX_ROWS })}</span>
              <span className="pg-import-drop-btn">{t('import.choose')}</span>
            </label>
            <p className="pg-import-cols">
              <b>{t('import.columns')}:</b>
            </p>
            <div className="pg-import-cols-list">
              {['reference', 'plate', 'container', 'company', 'driver', 'weight', 'arrival', 'gate', 'cargo'].map((c) => (
                <code key={c} className="pg-import-col">{c}</code>
              ))}
            </div>
            <p className="pg-import-cols">
              <a href="/samples/bookings-import-template.csv" download>{t('import.templateCsv')}</a>
              {' · '}
              <a href="/samples/bookings-import-template.xlsx" download>{t('import.templateXlsx')}</a>
            </p>
            {fileName && <p className="pg-import-file">{t('import.file')}: <span className="pg-mono">{fileName}</span></p>}
            {(busy === 'parsing' || busy === 'checking') && (
              <p className="pg-import-busy" role="status">
                {busy === 'parsing' ? t('import.parsing') : t('import.checking')}
              </p>
            )}
          </div>
        </div>
      )}

      {failure && (
        <div className="pg-card">
          <div className="pg-card-body">
            <div className="pg-state pg-state-error" role="alert">
              <div className="pg-state-icon" aria-hidden>!</div>
              <div className="pg-state-title">
                {t('import.err.' + failure.code) === 'import.err.' + failure.code
                  ? t('import.err.generic')
                  : t('import.err.' + failure.code)}
              </div>
              {failure.missing && failure.missing.length > 0 && (
                <div className="pg-state-hint">
                  {failure.code === 'too_many_rows'
                    ? failure.missing[0]
                    : missingLabel(failure.missing)}
                </div>
              )}
              <button type="button" className="pg-btn pg-btn-sm" onClick={reset}>{t('import.another')}</button>
            </div>
          </div>
        </div>
      )}

      {preview && (
        <div className="pg-card">
          <div className="pg-toolbar">
            <span className="pg-import-sum">
              <span className="pg-chip pg-chip-permitted">{t('import.rowOk')} {preview.summary.ok}</span>
              <span className="pg-chip pg-chip-exception">{t('import.rowWarn')} {preview.summary.warn}</span>
              <span className="pg-chip pg-chip-rejected">{t('import.rowError')} {preview.summary.error}</span>
            </span>
            <button
              type="button"
              className="pg-btn pg-btn-primary pg-btn-sm"
              disabled={busy === 'committing' || importable === 0}
              onClick={commit}
            >
              {busy === 'committing' ? t('import.committing') : t('import.confirm', { n: importable })}
            </button>
          </div>
          {preview.unknown.length > 0 && (
            <p className="pg-import-note">
              {t('import.unknownCols', { cols: preview.unknown.map((u) => u.header).join(' · ') })}
            </p>
          )}
          {importable === 0 && <p className="pg-import-note">{t('import.none')}</p>}
          <div className="pg-table-wrap">
            <table className="pg-table pg-import-table">
              <caption className="pg-visually-hidden">{t('import.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('import.colRow')}</th>
                  <th scope="col">{t('col.ref')}</th>
                  <th scope="col">{t('col.plate')}</th>
                  <th scope="col">{t('col.container')}</th>
                  <th scope="col">{t('col.arrival')}</th>
                  <th scope="col">{t('col.weight')}</th>
                  <th scope="col">{t('import.colVerdict')}</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.rowNo} className={'pg-import-row pg-import-row-' + row.status}>
                    <td className="pg-num">{row.rowNo}</td>
                    <td className="pg-mono pg-strong">{row.data.ref || '—'}</td>
                    <td className="pg-mono">{row.data.plate || '—'}</td>
                    <td className="pg-mono">{row.data.container || '—'}</td>
                    <td className="pg-num">{fmtWhen(row.data.arrival, lang)}</td>
                    <td className="pg-num">{row.data.weightKg == null ? '—' : row.data.weightKg.toLocaleString('en-US')}</td>
                    <td>
                      <span className={'pg-chip pg-chip-' + (row.status === 'ok' ? 'permitted' : row.status === 'warn' ? 'exception' : 'rejected')}>
                        {row.status === 'ok' ? t('import.rowOk') : row.status === 'warn' ? t('import.rowWarn') : t('import.rowError')}
                      </span>
                      {(row.errors.length > 0 || row.notes.length > 0) && (
                        <ul className="pg-import-reasons">
                          {row.errors.map((e, i) => <li key={'e' + i}>{reason(e.code, e.value)}</li>)}
                          {row.notes.map((n, i) => <li key={'n' + i} className="pg-muted">{reason(n.code, n.value)}</li>)}
                        </ul>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </>
  );
}
