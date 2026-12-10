// A container truck drawn as inline SVG so the screens are not pure text.
// Hand-drawn for this demo: no stock photo, no licence to worry about, and it
// stays crisp at any size because it is vector.
export function TruckArt({ width = 148, className = '' }: { width?: number; className?: string }) {
  return (
    <svg
      className={'pg-truck-art ' + className}
      width={width}
      height={(width * 92) / 148}
      viewBox="0 0 148 92"
      role="img"
      aria-hidden="true"
      focusable="false"
    >
      <ellipse cx="74" cy="82" rx="62" ry="5" fill="#0b5fa5" opacity=".08" />
      {/* container */}
      <rect x="8" y="26" width="84" height="40" rx="3" fill="#0b5fa5" />
      <rect x="8" y="26" width="84" height="40" rx="3" fill="none" stroke="#0a4d86" strokeWidth="2" />
      {[20, 32, 44, 56, 68, 80].map((x) => (
        <line key={x} x1={x} y1="28" x2={x} y2="64" stroke="#0a4d86" strokeWidth="2" opacity=".55" />
      ))}
      <rect x="8" y="58" width="84" height="8" fill="#0a4d86" opacity=".35" />
      {/* cab */}
      <path d="M96 38h22l12 14v14H96z" fill="#e8eef4" stroke="#b9c8d6" strokeWidth="2" strokeLinejoin="round" />
      <path d="M100 42h16l9 10h-25z" fill="#bfe0f7" stroke="#9cc4e2" strokeWidth="1.5" />
      <rect x="92" y="60" width="40" height="6" rx="2" fill="#0a4d86" opacity=".25" />
      {/* wheels */}
      {[26, 52, 112, 128].map((cx) => (
        <g key={cx}>
          <circle cx={cx} cy="70" r="9" fill="#24384b" />
          <circle cx={cx} cy="70" r="3.6" fill="#c9d5df" />
        </g>
      ))}
      {/* ground line */}
      <line x1="6" y1="79" x2="142" y2="79" stroke="#c9d5df" strokeWidth="2" strokeLinecap="round" />
      {/* gate arm, so the drawing says "port gate" and not just "truck" */}
      <line x1="132" y1="24" x2="132" y2="70" stroke="#0b5fa5" strokeWidth="3" strokeLinecap="round" />
      <rect x="132" y="24" width="14" height="4" rx="2" fill="#e0a12b" />
    </svg>
  );
}

export function EmptyTruck({ width = 120 }: { width?: number }) {
  return <TruckArt width={width} className="pg-truck-art-empty" />;
}
