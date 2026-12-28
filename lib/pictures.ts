/**
 * For PDFs the engine cannot shrink: draws every page and saves it as a picture in a new PDF.
 * Black-and-white pages stay crisp, others become JPEGs. Text can no longer be selected.
 */
import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import { encodeG4 } from "./g4";
import type { Quality } from "./types";

// Sharpest to smallest. Black-and-white pages use `ink` dots per inch, and never fewer than 150.
const LEVELS = [
  { dpi: 170, q: 0.8, ink: 300 },
  { dpi: 150, q: 0.75, ink: 260 },
  { dpi: 130, q: 0.7, ink: 230 },
  { dpi: 120, q: 0.65, ink: 200 },
  { dpi: 110, q: 0.6, ink: 185 },
  { dpi: 96, q: 0.6, ink: 170 },
  { dpi: 96, q: 0.5, ink: 160 },
  { dpi: 84, q: 0.48, ink: 150 },
  { dpi: 72, q: 0.45, ink: 150 },
];
type Level = (typeof LEVELS)[number];

type Picture = { data: Blob; encoding: "jpeg" | "fax" | "flate"; width: number; height: number; w: number; h: number };

async function render(page: PDFPageProxy, dpi: number) {
  const points = page.getViewport({ scale: 1 }); // the page as shown, rotation included
  const viewport = page.getViewport({ scale: Math.min(dpi / 72, 4000 / Math.max(points.width, points.height)) });
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(viewport.width));
  canvas.height = Math.max(1, Math.round(viewport.height));
  const context = canvas.getContext("2d", { willReadFrequently: true })!;
  await page.render({ canvas, viewport, background: "#fff" }).promise;
  return { canvas, context, w: points.width, h: points.height };
}

/** Text and line art: no colour, and no solid patches of grey such as a photo or shading would leave. */
function isBlackAndWhite(d: Uint8ClampedArray, width: number, height: number) {
  const TILE = 16;
  const across = Math.ceil(width / TILE);
  const greys = new Uint16Array(across * Math.ceil(height / TILE));
  let colour = 0;
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      const [r, g, b] = [d[i], d[i + 1], d[i + 2]];
      if (Math.max(r, g, b) - Math.min(r, g, b) > 40) colour++;
      const light = 0.299 * r + 0.587 * g + 0.114 * b;
      if (light > 60 && light < 215) greys[Math.floor(y / TILE) * across + Math.floor(x / TILE)]++;
    }
  }
  // Letters have soft grey edges, but never fill most of a tile with grey.
  const solid = greys.reduce((n, count) => n + (count > TILE * TILE * 0.7 ? 1 : 0), 0);
  return colour < width * height * 0.005 && solid <= greys.length * 0.005;
}

/** One bit per dot, losslessly packed: letter edges stay sharp and the file stays small. */
async function packBits(d: Uint8ClampedArray, width: number, height: number) {
  const stride = Math.ceil(width / 8);
  const bits = new Uint8Array(stride * height); // 0 is black, 1 is white
  for (let y = 0, i = 0; y < height; y++) {
    for (let x = 0; x < width; x++, i += 4) {
      if (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2] > 165) bits[y * stride + (x >> 3)] |= 128 >> (x & 7);
    }
  }
  // Fax coding wins on printed pages; plain packing wins on speckled or dithered ones.
  const fax = new Blob([encodeG4(bits, width, height)]);
  if (fax.size < bits.length / 10) return { data: fax, encoding: "fax" as const }; // nothing would beat that by much
  const flate = await new Response(new Blob([bits]).stream().pipeThrough(new CompressionStream("deflate"))).blob();
  return fax.size < flate.size ? { data: fax, encoding: "fax" as const } : { data: flate, encoding: "flate" as const };
}

function looksBlackAndWhite({ canvas, context }: Awaited<ReturnType<typeof render>>) {
  const answer = isBlackAndWhite(context.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height);
  canvas.width = canvas.height = 0;
  return answer;
}

async function draw(doc: PDFDocumentProxy, n: number, { dpi, q, ink }: Level, gray: boolean): Promise<Picture> {
  // One page object for both renders, so its scan is only decoded once.
  const page = await doc.getPage(n);
  // A first look at low resolution decides which kind of picture the page needs.
  const oneBit = looksBlackAndWhite(await render(page, 100));

  const { canvas, context, w, h } = await render(page, oneBit ? ink : dpi);
  page.cleanup();
  const { width, height } = canvas;
  let picture: Pick<Picture, "data" | "encoding">;
  if (oneBit) {
    picture = await packBits(context.getImageData(0, 0, width, height).data, width, height);
  } else {
    if (gray) {
      const image = context.getImageData(0, 0, width, height);
      const d = image.data;
      for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      context.putImageData(image, 0, 0);
    }
    const jpeg = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", q));
    if (!jpeg) throw new Error("Out of memory while drawing a page.");
    picture = { data: jpeg, encoding: "jpeg" };
  }
  canvas.width = canvas.height = 0; // give the pixels back straight away, which matters on phones
  return { ...picture, width, height, w, h };
}

/** How each kind of picture is declared inside the PDF. */
const declare = ({ encoding, width, height }: Picture) =>
  encoding === "jpeg" ? "/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode"
  : encoding === "flate" ? "/ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /FlateDecode"
  : `/ColorSpace /DeviceGray /BitsPerComponent 1 /Filter /CCITTFaxDecode /DecodeParms << /K -1 /Columns ${width} /Rows ${height} >>`;

/** A minimal PDF with one full-page picture per page. */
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
      `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} ${declare(p)} /Length ${p.data.size} >>\nstream\n`,
      p.data,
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

async function open(file: Blob, password?: string) {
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
  const close = () => {
    task.destroy();
    URL.revokeObjectURL(url);
  };
  return { doc: task.promise, close };
}

/** A scanned book or document that is black on white nearly throughout. */
export async function isBlackAndWhiteScan(file: Blob, password: string | undefined, signal: AbortSignal) {
  const pdf = await open(file, password);
  try {
    const doc = await pdf.doc;
    const count = Math.min(9, doc.numPages);
    let plain = 0;
    for (let i = 0; i < count; i++) {
      signal.throwIfAborted();
      const page = await doc.getPage(1 + Math.floor(((i + 0.5) * doc.numPages) / count));
      if (looksBlackAndWhite(await render(page, 100))) plain++;
      page.cleanup();
    }
    return plain >= count * 0.75; // a colour cover or a few plates do not change the answer
  } finally {
    pdf.close();
  }
}

/**
 * "Balanced" uses the sharpest level that a few sample pages suggest will meet the target;
 * "sharp" and "small" go straight to one end of the scale.
 */
export async function toPictures(
  file: Blob,
  target: number,
  { gray, password, quality }: { gray: boolean; password?: string; quality: Quality },
  signal: AbortSignal,
  onProgress: (page: number, total: number) => void,
): Promise<{ blob: Blob; pages: number }> {
  const pdf = await open(file, password);
  try {
    const doc = await pdf.doc;
    const total = doc.numPages;
    const count = Math.min(5, total);
    let low = quality === "small" ? LEVELS.length - 1 : 0;
    let high = quality === "sharp" ? 0 : LEVELS.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      let bytes = 0;
      for (let i = 0; i < count; i++) {
        signal.throwIfAborted();
        bytes += (await draw(doc, 1 + Math.floor(((i + 0.5) * total) / count), LEVELS[mid], gray)).data.size;
      }
      if ((bytes / count) * total <= target * 0.95) high = mid;
      else low = mid + 1;
    }
    const level = LEVELS[low];

    // Several pages at once, each lane with its own reader so their scans decode side by side.
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8;
    const cores = navigator.hardwareConcurrency || 2;
    // With fewer than four cores, side by side only gets in its own way.
    const lanes = cores < 4 ? 1 : Math.min(total, memory <= 4 || cores < 6 ? 2 : 3);
    const pictures: Picture[] = new Array(total);
    let next = 0;
    let finished = 0;
    let failed = false;
    await Promise.all(
      Array.from({ length: lanes }, async (_, lane) => {
        const own = lane ? await open(file, password) : pdf;
        try {
          const reader = await own.doc;
          while (next < total && !failed) {
            signal.throwIfAborted();
            const i = next++;
            pictures[i] = await draw(reader, i + 1, level, gray);
            onProgress(++finished, total);
          }
        } catch (error) {
          failed = true; // the other lanes stop after their current page
          throw error;
        } finally {
          if (lane) own.close();
        }
      }),
    );
    return { blob: assemble(pictures), pages: total };
  } finally {
    pdf.close();
  }
}
