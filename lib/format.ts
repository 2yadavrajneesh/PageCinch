export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  const mb = bytes / 1024 / 1024;
  return `${mb.toFixed(mb < 10 ? 1 : 0)} MB`;
}

/** The download name without ".pdf": the one typed in, or one made from the original's. */
export const defaultName = (file: string, kept?: boolean) => `${file.replace(/\.pdf$/i, "")}${kept ? "" : "-cinched"}`;

export function downloadName(job: { file: File; kept?: boolean; name?: string }) {
  // Characters that file systems refuse are dropped.
  const typed = job.name?.replace(/[\\/:*?"<>|\u0000-\u001f]/g, "").replace(/\.pdf$/i, "").trim();
  return `${typed || defaultName(job.file.name, job.kept)}.pdf`;
}

export function formatTimeLeft(seconds: number) {
  if (seconds < 10) return "A few seconds left";
  if (seconds < 90) return `About ${Math.ceil(seconds / 5) * 5} seconds left`;
  return `About ${Math.round(seconds / 60)} minutes left`;
}
