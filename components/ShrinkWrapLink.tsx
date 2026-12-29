/** The sister app, opened in a new tab so files here stay open. */
export function ShrinkWrapLink() {
  return (
    <a className="btn shrinkwrap" href="https://shrinkwrap-ten.vercel.app" target="_blank" rel="noopener" aria-label="Open ShrinkWrap" title="Open ShrinkWrap">
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M14 4h6v6M20 4l-9 9M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5" />
      </svg>
      <span className="wide">ShrinkWrap</span>
    </a>
  );
}
