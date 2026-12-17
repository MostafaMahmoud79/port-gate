import { useCallback, useState } from 'react';
import { api, type Lang, type YardMap as MapData } from '../api';
import { ErrorState, Skeleton, useAsync, useMeta } from '../components/ui';
import { Section } from '../components/bits';
import YardMap3D, { webglAvailable } from './YardMap3D';
import DrawnYard from './YardMap';

type T = (k: string, v?: Record<string, string | number>) => string;

/** One screen, two ways of drawing the same yard: the 3D scene when the device
 *  can run it, and the drawn map as the fallback the visitor can also choose. */
export default function MapScreen({ t, lang, tick, onOpenContainer, onOpenVessel, onOpenBlock }: {
  t: T;
  lang: Lang;
  tick: number;
  onOpenContainer: (id: string) => void;
  onOpenVessel: (id: string) => void;
  onOpenBlock: (block: string) => void;
}) {
  const { data, error, loading, reload } = useAsync<MapData>(() => api.map(), [tick]);
  const [mode, setMode] = useState<'3d' | '2d'>(() => (webglAvailable() ? '3d' : '2d'));
  const [fps, setFps] = useState(0);
  const onFps = useCallback((value: number) => setFps(value), []);

  useMeta({ title: t('map.title') + ' — ' + t('app.name'), description: t('map.sub') });

  const toggle = webglAvailable() ? (
    <div className="pg-map-zoom" role="group" aria-label={t('map.scene3d')}>
      <button type="button" className="pg-btn pg-btn-sm" aria-pressed={mode === '3d'} onClick={() => setMode('3d')}>{t('map.mode3d')}</button>
      <button type="button" className="pg-btn pg-btn-sm" aria-pressed={mode === '2d'} onClick={() => setMode('2d')}>{t('map.mode2d')}</button>
    </div>
  ) : null;

  if (loading && !data) return <Skeleton rows={4} variant="cards" />;
  if (error || !data) return <ErrorState message={t('common.error')} onRetry={reload} retryLabel={t('common.retry')} />;

  return (
    <>
      <div className="pg-page-head">
        <div>
          <h1 className="pg-page-title">{t('map.title')}</h1>
          <p className="pg-page-sub">{t('map.sub')}</p>
        </div>
        {toggle}
      </div>

      {mode === '3d' ? (
        <Section title={t('map.scene3d')} sub={t('map.drag3d')}>
          <YardMap3D
            t={t}
            lang={lang}
            data={data}
            onOpenContainer={onOpenContainer}
            onOpenVessel={onOpenVessel}
            onOpenBlock={onOpenBlock}
            onFps={onFps}
          />
          <p className="pg-hint">{fps > 0 ? t('map.fps', { n: fps }) : ' '}</p>
        </Section>
      ) : (
        <DrawnYard
          t={t}
          lang={lang}
          seed={data}
          hideHead
          onOpenContainer={onOpenContainer}
          onOpenVessel={onOpenVessel}
          onOpenBlock={onOpenBlock}
        />
      )}
    </>
  );
}
