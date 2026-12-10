/**
 * The eye button that sits inside a password field. It is a real button of
 * type="button", so Enter in the field still submits the form and Space or
 * Enter on the button toggles visibility instead.
 */
export function RevealButton({
  shown,
  onToggle,
  labelShow,
  labelHide,
}: {
  shown: boolean;
  onToggle: () => void;
  labelShow: string;
  labelHide: string;
}) {
  const label = shown ? labelHide : labelShow;
  return (
    <button
      type="button"
      className="pg-pw-btn"
      onClick={onToggle}
      aria-label={label}
      aria-pressed={shown}
      title={label}
    >
      {shown ? (
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
          <path
            d="M3 3l18 18M10.6 10.7a2 2 0 002.7 2.7"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path
            d="M6.4 6.6C4.3 8.1 2.8 10 2 12c1.7 3.6 5.4 6 10 6 1.6 0 3.1-.3 4.4-.9M17.9 17.1c2-1.4 3.4-3.1 4.1-5.1-1.7-3.6-5.4-6-10-6-.9 0-1.8.1-2.6.3"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false">
          <path
            d="M2 12c1.7-3.6 5.4-6 10-6s8.3 2.4 10 6c-1.7 3.6-5.4 6-10 6s-8.3-2.4-10-6z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <circle cx="12" cy="12" r="2.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
        </svg>
      )}
    </button>
  );
}
