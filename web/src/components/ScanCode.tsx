import { useCallback, useEffect, useRef, useState } from 'react';
import Dialog from './Dialog';

type T = (k: string, v?: Record<string, string | number>) => string;

export type ScanResult = { kind: 'container' | 'plate' | 'ref'; value: string };

// A container label carries a Code 128 barcode and a booking pass carries a QR
// code, so both arrive as text. The camera decodes on the device; when the
// browser has no camera or no code reader, a photo of the label does the same
// job, and typing the code by hand always remains.
const CONTAINER = /^[A-Z]{4}\d{7}$/;
const REF = /BK-\d{4,6}/i;

export function classifyScan(raw: string): ScanResult | null {
  const text = String(raw || '').trim();
  if (!text) return null;
  const ref = text.match(REF);
  if (ref) return { kind: 'ref', value: ref[0].toUpperCase() };
  const compact = text.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (CONTAINER.test(compact)) return { kind: 'container', value: compact };
  if (/^[A-Z]{4}\d{7}/.test(compact)) return { kind: 'container', value: compact.slice(0, 11) };
  // Anything with three or more digits and Arabic or Latin letters is a plate.
  const plate = text.replace(/\s+/g, ' ').trim();
  if ((plate.match(/\d/g) || []).length >= 3 && /[A-Za-z\u0600-\u06FF]/.test(plate)) return { kind: 'plate', value: plate };
  return null;
}

type Detector = { detect: (source: CanvasImageSource) => Promise<unknown> };
declare global {
  interface Window {
    BarcodeDetector?: new (options: { formats: string[] }) => Detector;
  }
}

function decodedValue(result: unknown): string | null {
  if (!Array.isArray(result)) return null;
  for (const entry of result) {
    const value: unknown = entry;
    if (value && typeof value === 'object' && 'rawValue' in value && typeof value.rawValue === 'string') return value.rawValue;
  }
  return null;
}

export default function ScanCode({ open, onClose, onResult, t }: {
  open: boolean; onClose: () => void; onResult: (r: ScanResult) => void; t: T;
}) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number>(0);
  const [camera, setCamera] = useState<'idle' | 'starting' | 'on' | 'denied' | 'unsupported'>('idle');
  const [message, setMessage] = useState('');
  const [manual, setManual] = useState('');

  const stop = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
    streamRef.current?.getTracks().forEach((tr) => tr.stop());
    streamRef.current = null;
    setCamera('idle');
  }, []);

  const emit = useCallback((text: string) => {
    const result = classifyScan(text);
    if (!result) {
      setMessage(t('scan.noMatch'));
      return false;
    }
    stop();
    onResult(result);
    return true;
  }, [onResult, stop, t]);

  // The frame loop: BarcodeDetector where the browser has one (Chrome on
  // Android reads QR and Code 128 natively), jsQR loaded on demand otherwise.
  const startLoop = useCallback(async (video: HTMLVideoElement) => {
    const detector: Detector | null = typeof window.BarcodeDetector === 'function'
      ? new window.BarcodeDetector({
          formats: ['qr_code', 'code_128', 'code_39', 'ean_13']
        })
      : null;
    const jsQR = detector ? null : (await import('jsqr')).default;
    const canvas = canvasRef.current || document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });

    const tick = async () => {
      if (!streamRef.current || !videoRef.current) return;
      const v = videoRef.current;
      if (v.readyState >= 2 && ctx) {
        try {
          if (detector) {
            const codes = await detector.detect(v);
            const raw = decodedValue(codes);
            if (raw && emit(raw)) return;
          } else if (jsQR) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
            if (code && code.data) {
              if (emit(code.data)) return;
            }
          }
        } catch { /* a frame that will not decode is not an error */ }
      }
      rafRef.current = requestAnimationFrame(() => { void tick(); });
    };
    void tick();
  }, [emit]);

  const start = useCallback(async () => {
    if (!navigator.mediaDevices?.getUserMedia) { setCamera('unsupported'); return; }
    setCamera('starting');
    setMessage('');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false });
      streamRef.current = stream;
      const v = videoRef.current;
      if (!v) return;
      v.srcObject = stream;
      await v.play().catch(() => {});
      setCamera('on');
      await startLoop(v);
    } catch {
      setCamera('denied');
    }
  }, [startLoop]);

  // Start the camera when the sheet opens, and always release it on close.
  useEffect(() => {
    if (!open) { stop(); setMessage(''); setManual(''); return; }
    const id = window.setTimeout(() => { void start(); }, 120);
    return () => { window.clearTimeout(id); stop(); };
  }, [open, start, stop]);

  const onFile = async (file: File | null) => {
    if (!file) return;
    setMessage('');
    const bitmap = await createImageBitmap(file).catch(() => null);
    if (!bitmap) { setMessage(t('scan.noMatch')); return; }
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(bitmap, 0, 0);
    const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const jsQR = (await import('jsqr')).default;
    const code = jsQR(img.data, img.width, img.height, { inversionAttempts: 'attemptBoth' });
    if (code && code.data) emit(code.data);
    else setMessage(t('scan.noMatch'));
  };

  return (
    <Dialog
      open={open}
      onClose={() => { stop(); onClose(); }}
      title={t('scan.title')}
      description={t('scan.sub')}
      closeLabel={t('common.close')}
      footer={
        <>
          <button type="button" className="pg-btn" onClick={() => { stop(); onClose(); }}>{t('common.cancel')}</button>
          <button
            type="button"
            className="pg-btn pg-btn-primary"
            disabled={!manual.trim()}
            onClick={() => { if (!emit(manual)) setManual(''); }}
          >
            {t('scan.use')}
          </button>
        </>
      }
    >
      <div className="pg-scan">
        <div className={'pg-scan-stage pg-scan-' + camera}>
          <video ref={videoRef} className="pg-scan-video" playsInline muted aria-label={t('scan.camera')} />
          <div className="pg-scan-frame" aria-hidden />
          {camera !== 'on' && (
            <div className="pg-scan-hint">
              {camera === 'starting' ? t('scan.starting')
                : camera === 'denied' ? t('scan.denied')
                : camera === 'unsupported' ? t('scan.unsupported')
                : t('scan.ready')}
            </div>
          )}
        </div>
        <canvas ref={canvasRef} className="pg-scan-canvas" aria-hidden />

        <div className="pg-scan-actions">
          <label className="pg-btn pg-btn-sm pg-scan-file">
            {t('scan.photo')}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => { void onFile(e.target.files?.[0] ?? null); e.currentTarget.value = ''; }}
            />
          </label>
          {camera === 'on' ? (
            <button type="button" className="pg-btn pg-btn-sm" onClick={stop}>{t('scan.stop')}</button>
          ) : (
            <button type="button" className="pg-btn pg-btn-sm" onClick={() => { void start(); }}>{t('scan.start')}</button>
          )}
        </div>

        {message && <div className="pg-error" role="alert">{message}</div>}

        <div className="pg-field" style={{ marginTop: 10 }}>
          <label className="pg-label" htmlFor="scan-manual">{t('scan.manual')}</label>
          <input
            id="scan-manual"
            className="pg-input pg-input-mono"
            dir="ltr"
            value={manual}
            placeholder="MSCU4183729"
            onChange={(e) => setManual(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (emit(manual)) setManual(''); } }}
          />
          <span className="pg-hint">{t('scan.hint')}</span>
        </div>
      </div>
    </Dialog>
  );
}
