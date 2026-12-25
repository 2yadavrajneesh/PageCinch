/** PageCinch mark: a page pinched at the waist by a belt. Keep in sync with app/icon.svg. */
export function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg viewBox="0 0 64 64" width={size} height={size} role="img" aria-label="PageCinch">
      <defs>
        <linearGradient id="pc-bg" x1="6" y1="4" x2="58" y2="60" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#2dd4bf" />
          <stop offset="1" stopColor="#0f766e" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="url(#pc-bg)" />
      <path d="M17 12h30c-1 9-7 13-7 20s6 11 7 20H17c1-9 7-13 7-20s-6-11-7-20z" fill="#fff" />
      <rect x="15" y="28" width="34" height="8" rx="4" fill="#fde68a" />
    </svg>
  );
}
