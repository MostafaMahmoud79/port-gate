import { Lang } from '../api';
import { useMeta } from '../components/ui';

type T = (k: string, v?: Record<string, string | number>) => string;

export default function NotFound({ t, lang, setLang }: { t: T; lang: Lang; setLang: (l: Lang) => void }) {
  useMeta({ title: t('nf.title'), description: t('nf.body') });
  return (
    <div className="pg-public">
      <div className="pg-public-bar">
        <div className="pg-brand">
          <div className="pg-mark" aria-hidden>PG</div>
          <div className="pg-brand-text">
            <span className="pg-brand-name">{t('app.name')}</span>
            <span className="pg-brand-sub">{t('app.sub')}</span>
          </div>
        </div>
        <div className="pg-lang" role="group" aria-label={t('lang.label')}>
          <button aria-pressed={lang === 'ar'} onClick={() => setLang('ar')}>العربية</button>
          <button aria-pressed={lang === 'en'} onClick={() => setLang('en')}>EN</button>
        </div>
      </div>
      <div className="pg-card">
        <div className="pg-state" role="alert">
          <div className="pg-state-icon" aria-hidden>404</div>
          <h1 className="pg-state-title">{t('nf.title')}</h1>
          <p className="pg-state-hint">{t('nf.body')}</p>
          <a className="pg-btn pg-btn-primary pg-btn-sm" href="/">{t('nf.home')}</a>
        </div>
      </div>
    </div>
  );
}
