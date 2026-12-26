/** What happens to your files. A native popover, so Esc and clicking outside close it. */
export function About() {
  return (
    <>
      <button className="btn about-button" popoverTarget="about" aria-label="About your files" title="About your files">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <circle cx="12" cy="12" r="10" />
          <path d="M12 16v-4M12 8h.01" />
        </svg>
      </button>
      <div id="about" popover="auto" className="about">
        <h2>Your files</h2>
        <p>
          PDFs are compressed on your device and are never uploaded. Your files and results stay in this browser for 24
          hours, so a refresh doesn’t lose your work; ✕ or Clear all deletes them right away. Passwords are never saved.
        </p>
        <h2>Good to know</h2>
        <p>Very large files need a lot of memory. Compressing a digitally signed PDF voids its signature.</p>
        <h2>Install the app</h2>
        <p>
          Use the Install button, or your browser’s menu. On iPhone and iPad, tap Share, then Add to Home Screen. Open
          the installed app once while online so it can work offline.
        </p>
      </div>
    </>
  );
}
