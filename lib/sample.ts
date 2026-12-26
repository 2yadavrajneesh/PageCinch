/** Which pages to try the settings on, so one full run is usually enough. */
export async function samplePages(file: Blob, password?: string): Promise<{ list: string; count: number; total: number } | undefined> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/worker.mjs";
  const url = URL.createObjectURL(file);
  const task = pdfjs.getDocument({ url, password });
  try {
    const total = (await task.promise).numPages;
    if (total <= 12) return; // a sample would be most of the file
    const count = Math.min(10, Math.ceil(total / 2));
    // Unevenly spaced, so a repeating layout (say, a photo every fifth page) cannot fool the sample.
    const picked = new Set<number>();
    for (let i = 1; picked.size < count; i++) picked.add(1 + Math.floor(((i * 0.618034) % 1) * total));
    return { list: [...picked].sort((a, b) => a - b).join(","), count, total };
  } finally {
    task.destroy();
    URL.revokeObjectURL(url);
  }
}
