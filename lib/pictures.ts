/**
 * For PDFs the engine cannot shrink: draws every page and saves it as a JPEG in a new PDF.
 * The size then depends only on the number of pages, but text can no longer be selected.
 */
import type { PDFDocumentProxy } from "pdfjs-dist";

// Sharpest to smallest.
const LEVELS = [
  { dpi: 150, q: 0.75 },
  { dpi: 120, q: 0.65 },
  { dpi: 96, q: 0.55 },
  { dpi: 72, q: 0.45 },
];

type Picture = { jpeg: Blob; width: number; height: number; w: number; h: number };

async function draw(doc: PDFDocumentProxy, n: number, { dpi, q }: (typeof LEVELS)[number], gray: boolean): Promise<Picture> {
  const page = await doc.getPage(n);
  const points = page.getViewport({ scale: 1 }); // the page as shown, rotation included
  const scale = Math.min(dpi / 72, 4000 / Math.max(points.width, points.height));
  const viewport = page.getViewport({ scale });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const context = canvas.getContext("2d")!;
  await page.render({ canvas, viewport, background: "#fff" }).promise;
  if (gray) {
    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const d = image.data;
    for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
    context.putImageData(image, 0, 0);
  }
  const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", q));
  const picture = { jpeg: jpeg!, width: canvas.width, height: canvas.height, w: points.width, h: points.height };
  canvas.width = canvas.height = 0; // give the pixels back straight away, which matters on phones
  page.cleanup();
  if (!jpeg) throw new Error("Out of memory while drawing a page.");
  return picture;
}

/** A minimal PDF with one full-page JPEG per page. */
function assemble(pictures: Picture[]): Blob {
  const parts: (string | Blob)[] = [];
  const offsets: number[] = [];
  let length = 0;
  const add = (part: string | Blob) => {
    parts.push(part);
    length += typeof part === "string" ? part.length : part.size;
  };
  const object = (id: number, ...body: (string | Blob)[]) => {
    offsets[id] = length;
    add(`${id} 0 obj\n`);
    body.forEach(add);
    add("\nendobj\n");
  };

  add("%PDF-1.5\n");
  const pageId = (i: number) => 3 + i * 3;
  object(1, "<< /Type /Catalog /Pages 2 0 R >>");
  object(2, `<< /Type /Pages /Count ${pictures.length} /Kids [${pictures.map((_, i) => `${pageId(i)} 0 R`).join(" ")}] >>`);
  pictures.forEach((p, i) => {
    const id = pageId(i);
    const [w, h] = [p.w.toFixed(2), p.h.toFixed(2)];
    const content = `q ${w} 0 0 ${h} 0 0 cm /P Do Q`;
    object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Contents ${id + 1} 0 R /Resources << /XObject << /P ${id + 2} 0 R >> >> >>`);
    object(id + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    object(
      id + 2,
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.size} >>\nstream\n`,
      p.jpeg,
      "\nendstream",
    );
  });

  const count = offsets.length;
  const start = length;
  add(`xref\n0 ${count}\n0000000000 65535 f \n`);
  add(offsets.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join(""));
  add(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF\n`);
  return new Blob(parts, { type: "application/pdf" });
}

/** Uses the sharpest level that a few sample pages suggest will meet the target. */
export async function toPictures(
  file: Blob,
  target: number,
  { gray, password }: { gray: boolean; password?: string },
  signal: AbortSignal,
  onProgress: (page: number, total: number) => void,
): Promise<{ blob: Blob; pages: number }> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/worker.mjs";
  const url = URL.createObjectURL(file);
  const task = pdfjs.getDocument({
    url,
    password,
    cMapUrl: "/pdfjs/cmaps/",
    cMapPacked: true,
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
  });
  try {
    const doc = await task.promise;
    const total = doc.numPages;
    const count = Math.min(5, total);
    let level = LEVELS[LEVELS.length - 1];
    for (const candidate of LEVELS) {
      let bytes = 0;
      for (let i = 0; i < count; i++) {
        signal.throwIfAborted();
        bytes += (await draw(doc, 1 + Math.floor(((i + 0.5) * total) / count), candidate, gray)).jpeg.size;
      }
      if ((bytes / count) * total <= target * 0.95) {
        level = candidate;
        break;
      }
    }
    const pictures: Picture[] = [];
    for (let n = 1; n <= total; n++) {
      signal.throwIfAborted();
      pictures.push(await draw(doc, n, level, gray));
      onProgress(n, total);
    }
    return { blob: assemble(pictures), pages: total };
  } finally {
    task.destroy();
    URL.revokeObjectURL(url);
  }
}
