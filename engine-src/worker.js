// Runs Ghostscript off the main thread. One worker handles one file, then is discarded.
import load from "./gs.js";
import { PDFDocument, PDFName, PDFDict, PDFRawStream } from "./pdf-lib.js";

const LEVELS = {
  light: { preset: "printer", dpi: 220 },
  balanced: { preset: "ebook", dpi: 130 },
  strong: { preset: "screen", dpi: 80 },
  extreme: { preset: "screen", dpi: 50 },
};
const ORDER = ["light", "balanced", "strong", "extreme"];

async function loadEngine(print) {
  return load({ locateFile: () => new URL("./gs.wasm", import.meta.url).href, print, printErr: print });
}

/** One Ghostscript run over the bytes already in memory. */
async function pass(bytes, level, { gray, password, pages, split }) {
  let total = 0;
  let done = 0;
  let needsPassword = false;
  let damaged = false;
  const gs = await loadEngine((line) => {
    const range = /^Processing pages (\d+) through (\d+)/.exec(line);
    if (range) total = Number(range[2]);
    if (/^Page \d+/.test(line) && level && !pages) postMessage({ type: "progress", page: ++done, total, level });
    if (/requires a password|Password did not work/i.test(line)) needsPassword = true;
    if (/had errors that were repaired or ignored/i.test(line)) damaged = true;
  });
  gs.FS.writeFile("/in.pdf", bytes, { canOwn: true });

  // With no level this is the reference copy: same pages, images left alone.
  const { preset, dpi } = LEVELS[level] ?? {};
  const args = ["-sDEVICE=pdfwrite", "-dNOPAUSE", "-dBATCH", "-dSAFER", "-dDetectDuplicateImages=true"];
  if (level) args.push(`-dPDFSETTINGS=/${preset}`);
  for (const k of ["Color", "Gray"]) {
    if (!level) args.push(`-dDownsample${k}Images=false`);
    else
      args.push(
        `-dDownsample${k}Images=true`,
        `-d${k}ImageDownsampleType=/Bicubic`,
        `-d${k}ImageResolution=${dpi}`,
        `-d${k}ImageDownsampleThreshold=1.1`,
      );
  }
  if (gray) args.push("-sColorConversionStrategy=Gray", "-dProcessColorModel=/DeviceGray");
  if (password) args.push(`-sPDFPassword=${password}`);
  if (pages) args.push(`-sPageList=${pages.join(",")}`);
  args.push(`-sOutputFile=${split ? "/out%d.pdf" : "/out.pdf"}`, "/in.pdf");

  let code;
  try {
    code = gs.callMain(args);
  } catch (err) {
    if (needsPassword) return { needsPassword };
    throw err;
  }
  if (needsPassword) return { needsPassword };
  if (code !== 0 || (!pages && total === 0)) throw new Error("unreadable");
  if (split) return { sizes: pages.map((_, i) => gs.FS.stat(`/out${i + 1}.pdf`).size) };
  return { bytes: gs.FS.readFile("/out.pdf"), pages: total, damaged };
}

async function countPages(bytes, password) {
  const lines = [];
  const gs = await loadEngine((line) => lines.push(line));
  gs.FS.writeFile("/in.pdf", bytes, { canOwn: true });
  const args = ["-dNODISPLAY", "-dQUIET", "-dBATCH", "-dNOPAUSE", "--permit-file-read=/in.pdf"];
  if (password) args.push(`-sPDFPassword=${password}`);
  args.push("-c", "(/in.pdf) (r) file runpdfbegin pdfpagecount = quit");
  try {
    gs.callMain(args);
  } catch {
    // judged from the output below
  }
  if (lines.some((l) => /requires a password|Password did not work/i.test(l))) return { needsPassword: true };
  const count = Number(lines.find((l) => /^\d+$/.test(l.trim())) ?? 0);
  if (!count) throw new Error("unreadable");
  return { count };
}

const SAMPLE = 4;
const IMAGE_SAMPLE = 6;

/** Bytes of image data on each page. Returns null if the file can't be inspected this way. */
async function imageWeights(bytes) {
  try {
    const doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false });
    const { context } = doc;
    const seen = new Set(); // a shared image is stored once, so count it once
    const measure = (resources) => {
      const xobjects = resources?.lookupMaybe(PDFName.of("XObject"), PDFDict);
      let sum = 0;
      for (const [, ref] of xobjects?.entries() ?? []) {
        if (seen.has(ref)) continue;
        seen.add(ref);
        const stream = context.lookup(ref);
        if (!(stream instanceof PDFRawStream)) continue;
        const subtype = stream.dict.get(PDFName.of("Subtype"));
        if (subtype === PDFName.of("Image")) sum += stream.contents.length;
        else if (subtype === PDFName.of("Form")) sum += measure(stream.dict.lookupMaybe(PDFName.of("Resources"), PDFDict));
      }
      return sum;
    };
    return doc.getPages().map((page) => measure(page.node.Resources()));
  } catch {
    return null;
  }
}

/**
 * Picks pages so that each stands for an equal share of the image data, from the smallest images to the
 * largest. Returns page number -> number of shares.
 */
function pickByImage(weights, total) {
  const order = weights.map((w, i) => [w, i + 1]).sort((a, b) => a[0] - b[0]);
  const picks = new Map();
  let at = 0;
  let below = 0;
  for (let i = 0; i < IMAGE_SAMPLE; i++) {
    const spot = ((i + 0.5) / IMAGE_SAMPLE) * total;
    while (at < order.length - 1 && below + order[at][0] < spot) below += order[at++][0];
    picks.set(order[at][1], (picks.get(order[at][1]) ?? 0) + 1);
  }
  return picks;
}

/** Compresses a few representative pages and scales the result up. */
async function estimate(file, bytes, options) {
  const { count, needsPassword } = await countPages(bytes, options.password);
  if (needsPassword) return postMessage({ type: "password" });
  postMessage({ type: "pages", count });

  const small = count <= SAMPLE;
  const weights = small ? null : await imageWeights(bytes);
  let images = weights?.length === count ? weights.reduce((a, b) => a + b, 0) : 0;
  images = Math.min(images, file.size);
  const byImage = images > file.size * 0.2;
  const picks = byImage ? pickByImage(weights, weights.reduce((a, b) => a + b, 0)) : null;
  const all = (n) => Array.from({ length: n }, (_, i) => i + 1);
  const pages = small
    ? all(count)
    : picks
      ? [...picks.keys()].sort((a, b) => a - b)
      : all(SAMPLE).map((i) => Math.floor(((i - 0.5) * count) / SAMPLE) + 1);
  const sample = { ...options, pages, split: !!picks };
  const reference = small ? null : await pass(bytes, null, { ...sample, gray: false });

  for (const level of ORDER) {
    const out = await pass(bytes, level, sample);
    let size;
    if (picks) {
      // Scale only the image share; text and fonts stay about the same.
      let ratio = 0;
      pages.forEach((page, i) => {
        ratio += Math.min(out.sizes[i] / reference.sizes[i], 1) * (picks.get(page) / IMAGE_SAMPLE);
      });
      size = file.size - images + images * ratio;
    } else {
      size = small ? out.bytes.length : (file.size * out.bytes.length) / reference.bytes.length;
    }
    postMessage({ type: "estimate", level, size: Math.round(Math.min(size, file.size)) });
  }
  postMessage({ type: "estimated" });
}

onmessage = async ({ data: { mode, file, level, targetBytes, gray, password } }) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (mode === "estimate") return await estimate(file, bytes, { gray, password });
    // With a target size, start gentle and tighten until the result fits.
    const levels = targetBytes ? ORDER : [level];
    let best;
    for (const current of levels) {
      const result = await pass(bytes, current, { gray, password });
      if (result.needsPassword) return postMessage({ type: "password" });
      if (!best || result.bytes.length < best.bytes.length) best = { ...result, level: current };
      if (targetBytes && best.bytes.length <= targetBytes) break;
    }
    const blob = new Blob([best.bytes], { type: "application/pdf" });
    postMessage({ type: "done", blob, pages: best.pages, level: best.level, damaged: best.damaged });
  } catch (err) {
    const memory = /memory|allocation|OOM/i.test(String(err));
    postMessage({
      type: "error",
      message: memory
        ? "This device ran out of memory. Close other tabs, or try a computer with more RAM."
        : "This PDF could not be read. It may be damaged.",
    });
  }
};
