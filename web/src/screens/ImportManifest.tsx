import { useEffect, useState } from 'react';
import { api, ApiError, type ImportFile, type Lang, type ManifestPreview, type Vessel } from '../api';
import { errorText } from '../errors';
import { ErrorState, useMeta, useToast } from '../components/ui';
import { Field, Section } from '../components/bits';
import { fmtNum } from '../i18n';

type T = (k: string, v?: Record<string, string | number>) => string;

async function parseFile(file: File): Promise<ImportFile> {
  const XLSX = await import('xlsx');
  const isCsv = /\.csv$/i.test(file.name);
  const wb = isCsv
    ? XLSX.read(await file.text(), { type: 'string', raw: false })
    : XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const name = wb.SheetNames[0];
  const sheet = name ? wb.Sheets[name] : undefined;
  if (!sheet) return { headers: [], rows: [] };
  const grid = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, raw: true, defval: '', blankrows: false });
  const first = grid[0] ?? [];
  const headers = first.map((h) => String(h ?? ''));
  const rows = grid.slice(1, 201).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []));
  return { headers, rows };
}

export default function ImportManifest({ t, lang, onDone }: { t: T; lang: Lang; onDone: (vesselId: string) => void }) {
  const [vessels, setVessels] = useState<Vessel[]>([]);
  const [vesselId, setVesselId] = useState('');
  const [file, setFile] = useState<ImportFile | null>(null);
  const [fileName, setFileName] = useState('');
  const [preview, setPreview] = useState<ManifestPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const toast = useToast();

  useMeta({ title: t('import.title') + ' — ' + t('app.name'), description: t('import.sub') });

  useEffect(() => {
    api.vessels()
      .then((r) => {
        setVessels(r.vessels);
        const firstOpen = r.vessels.find((v) => v.status !== 'completed');
        setVesselId(firstOpen?.id ?? r.vessels[0]?.id ?? '');
      })
      .catch(() => setError(true));
  }, []);

  const pick = async (picked: File | undefined) => {
    if (!picked) return;
    setBusy(true);
    setError(false);
    setPreview(null);
    try {
      const parsed = await parseFile(picked);
      setFile(parsed);
      setFileName(picked.name);
      if (parsed.headers.length) {
        const result = await api.previewManifest(parsed);
        setPreview(result);
      }
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  };

  const commit = async () => {
    if (!file || !preview || !vesselId) return;
    setBusy(true);
    try {
      const result = await api.commitManifest({ ...file, vesselId });
      toast.push(t('import.done', { n: result.created.length }));
      onDone(vesselId);
    } catch (err) {
      toast.push(errorText(t, err), 'error');
    } finally {
      setBusy(false);
    }
  };

  const sample = async () => {
    const XLSX = await import('xlsx');
    const rows = [
      ['Container', 'Size', 'Type', 'Line', 'BL', 'Customer', 'DG', 'OOG', 'Weight', 'Seal'],
      ['MSCU1234567', '40', '42G1', 'MSC', 'BL7001234', 'Nile Trading Co.', 'no', 'no', '24500', 'SL100234'],
      ['MSKU7654321', '20', '22G1', 'Maersk', 'BL7001235', 'Al Ahram Foods', 'no', 'no', '16800', 'SL100235'],
      ['CMAU4455667', '40', '45G1', 'CMA CGM', 'BL7001236', 'Delta Chemicals', 'yes', 'no', '27800', 'SL100236']
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Manifest');
    XLSX.writeFile(wb, 'saha-manifest-sample.xlsx');
  };

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('import.title')}</h1>
          <p className="pg-page-sub">{t('import.sub')}</p>
        </div>
        <button type="button" className="pg-btn pg-btn-sm" onClick={() => void sample()}>{t('import.sample')}</button>
      </div>

      <Section title={t('import.file')} sub={t('import.sub')}>
        <Field label={t('import.vessel')}>
          <select className="pg-input" value={vesselId} onChange={(e) => setVesselId(e.target.value)}>
            {vessels.map((v) => (
              <option key={v.id} value={v.id}>{v.name} · {v.voyage} · {t('vessel.' + v.status)}</option>
            ))}
          </select>
        </Field>
        <label className="pg-import-drop" htmlFor="manifest-file">
          <span className="pg-import-drop-title">{t('import.file')}</span>
          <span className="pg-import-drop-hint">xlsx · csv</span>
          <span className="pg-import-drop-btn">{t('common.open')}</span>
          <input
            id="manifest-file"
            className="pg-import-input"
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
        </label>
        {fileName && <p className="pg-import-file">{t('import.file')}: <span className="pg-mono">{fileName}</span></p>}
        {busy && <p className="pg-import-busy" role="status">{t('common.saving')}</p>}
        {error && <ErrorState message={t('common.error')} retryLabel={t('common.retry')} onRetry={() => setError(false)} />}
      </Section>

      {preview && (
        <Section
          title={t('import.preview')}
          sub={t('import.okRows', { n: preview.summary.ok }) + ' · ' + t('import.badRows', { n: preview.summary.error })}
          action={(
            <button
              type="button"
              className="pg-btn pg-btn-primary pg-btn-sm"
              disabled={busy || !vesselId || preview.summary.ok === 0}
              onClick={() => void commit()}
            >
              {t('import.commit', { n: preview.summary.ok })}
            </button>
          )}
        >
          {preview.unknownColumns.length > 0 && (
            <p className="pg-callout">{t('import.unknownColumns', { cols: preview.unknownColumns.join(', ') })}</p>
          )}
          <div className="pg-table-wrap">
            <table className="pg-table">
              <thead>
                <tr>
                  <th scope="col">{t('import.row')}</th>
                  <th scope="col">{t('containers.number')}</th>
                  <th scope="col">{t('containers.size')}</th>
                  <th scope="col">{t('containers.line')}</th>
                  <th scope="col">{t('containers.customer')}</th>
                  <th scope="col">{t('box.weight')}</th>
                  <th scope="col">{t('common.status')}</th>
                </tr>
              </thead>
              <tbody>
                {preview.rows.map((row) => (
                  <tr key={row.rowNo} className={row.status === 'error' ? 'pg-import-row-error' : ''}>
                    <td className="pg-num">{row.rowNo}</td>
                    <td className="pg-mono">{row.data.number}</td>
                    <td className="pg-num">{row.data.size}</td>
                    <td>{row.data.line}</td>
                    <td>{row.data.customer}</td>
                    <td className="pg-num">{fmtNum(row.data.grossKg)}</td>
                    <td>
                      {row.status === 'ok'
                        ? <span className="pg-chip pg-chip-checked">{t('import.okRows', { n: 1 })}</span>
                        : <span className="pg-chip pg-chip-rejected">{row.errors.map((e) => t('import.err.' + e)).join(' · ')}</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}
    </>
  );
}
