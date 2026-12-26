/** PageCinch mark: two page corners closing in on each other. Keep in sync with app/icon.svg. */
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
      <path d="M13 13h17L13 30zM51 51H34l17-17z" fill="#fde68a" />
      <path d="M36 13h11a4 4 0 0 1 4 4v11L36 28zM28 51H17a4 4 0 0 1-4-4V36h15z" fill="#fff" />
    </svg>
  );
}
