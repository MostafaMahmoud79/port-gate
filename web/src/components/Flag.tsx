// A flag drawn as bars rather than an emoji, so it looks the same on every
// phone and in a headless browser. Only the flags the demo flies are here.
const FLAGS: Record<string, string[]> = {
  DE: ['#000000', '#dd0000', '#ffce00'],
  PA: ['#ffffff', '#d21034', '#005293'],
  LR: ['#ffffff', '#bf0a30', '#ffffff'],
  DK: ['#c8102e', '#ffffff', '#c8102e'],
  FR: ['#0055a4', '#ffffff', '#ef4135'],
  HK: ['#de2910', '#de2910', '#de2910'],
  TW: ['#fe0000', '#000095', '#fe0000'],
  EG: ['#ce1126', '#ffffff', '#000000'],
  GR: ['#0d5eaf', '#ffffff', '#0d5eaf'],
  CY: ['#ffffff', '#d57800', '#ffffff'],
  SA: ['#006c35', '#ffffff', '#006c35']
};

export function Flag({ code, size = 18, title }: { code: string; size?: number; title?: string }) {
  const bars = FLAGS[code.toUpperCase()] ?? ['#9aa7b4', '#c9d3dc', '#9aa7b4'];
  const h = Math.round(size * 0.66);
  return (
    <svg width={size} height={h} viewBox="0 0 30 20" role="img" aria-label={title || code} className="pg-flag">
      {title ? <title>{title}</title> : null}
      <rect x="0" y="0" width="30" height="20" rx="2" fill={bars[0]} />
      <rect x="0" y="6.6" width="30" height="6.8" fill={bars[1]} />
      <rect x="0" y="13.4" width="30" height="6.6" rx="2" fill={bars[2]} />
      <rect x="0" y="0" width="30" height="20" rx="2" fill="none" stroke="rgba(0,0,0,.18)" strokeWidth="1" />
    </svg>
  );
}
