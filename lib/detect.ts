/** Tells scans and photo PDFs apart from PDFs with real text, by looking at a few pages. */
export type Kind = "image" | "text" | "mixed";

const seen = new WeakMap<Blob, Promise<Kind | undefined>>(); // the panel and the queue both ask

export function detectKind(file: Blob, password?: string): Promise<Kind | undefined> {
  let answer = seen.get(file);
  if (!answer) {
    answer = look(file, password).catch(() => {
      seen.delete(file); // locked files are asked again once there is a password
      return undefined;
    });
    seen.set(file, answer);
  }
  return answer;
}

async function look(file: Blob, password?: string): Promise<Kind> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/worker.mjs";
  const url = URL.createObjectURL(file);
  const task = pdfjs.getDocument({ url, password, cMapUrl: "/pdfjs/cmaps/", cMapPacked: true, wasmUrl: "/pdfjs/wasm/" });
  try {
    const doc = await task.promise;
    const count = Math.min(6, doc.numPages);
    const { OPS } = pdfjs;
    const paints = new Set<number>([OPS.paintImageXObject, OPS.paintImageMaskXObject, OPS.paintInlineImageXObject]);
    let characters = 0;
    let images = false;
    for (let i = 0; i < count; i++) {
      const page = await doc.getPage(1 + Math.floor(((i + 0.5) * doc.numPages) / count));
      const text = await page.getTextContent();
      characters += text.items.reduce((sum, item) => sum + ("str" in item ? item.str.trim().length : 0), 0);
      if (!images) images = (await page.getOperatorList()).fnArray.some((op) => paints.has(op));
      page.cleanup();
    }
    // A page number or stamp on each scan is not real text.
    const hasText = characters / count >= 25;
    if (!images) return "text";
    return hasText ? "mixed" : "image";
  } finally {
    task.destroy();
    URL.revokeObjectURL(url);
  }
}
