// Runs Ghostscript off the main thread. One worker does one job, then is discarded.
import load from "./gs.js";

// Gentlest to strongest. q is Ghostscript's JPEG QFactor: lower keeps more detail.
// The first step only tidies the file and leaves the pictures exactly as they are.
const STEPS = [
  { dpi: 0, q: 0 },
  { dpi: 600, q: 0.08 },
  { dpi: 300, q: 0.15 },
  { dpi: 220, q: 0.25 },
  { dpi: 180, q: 0.4 },
  { dpi: 150, q: 0.6 },
  { dpi: 120, q: 0.76 },
  { dpi: 96, q: 0.9 },
  { dpi: 72, q: 1.2 },
  { dpi: 50, q: 2 },
];

async function engine(bytes, print = () => {}) {
  const gs = await load({ locateFile: () => new URL("./gs.wasm", import.meta.url).href, print, printErr: print });
  gs.FS.writeFile("/in.pdf", bytes, { canOwn: true });
  return gs;
}

const isLocked = (line) => /requires a password|Password did not work/i.test(line);
const secret = (password) => (password ? [`-sPDFPassword=${password}`] : []);

function jpeg(q) {
  const sampling = q > 0.5 ? "/HSamples [2 1 1 2] /VSamples [2 1 1 2]" : "/HSamples [1 1 1 1] /VSamples [1 1 1 1]";
  const dict = `<< /QFactor ${q} /Blend 1 /ColorTransform 1 ${sampling} >>`;
  const keys = ["ColorACSImageDict", "ColorImageDict", "GrayACSImageDict", "GrayImageDict"];
  return `<< ${keys.map((k) => `/${k} ${dict}`).join(" ")} >> setdistillerparams`;
}

async function compressOnce(bytes, { dpi, q }, { gray, password }, onPage) {
  let total = 0;
  let done = 0;
  let locked = false;
  let damaged = false;
  const gs = await engine(bytes, (line) => {
    const range = /^Processing pages (\d+) through (\d+)/.exec(line);
    if (range) total = Number(range[2]);
    if (/^Page \d+/.test(line)) onPage(++done, total);
    if (isLocked(line)) locked = true;
    if (/had errors that were repaired or ignored/i.test(line)) damaged = true;
  });

  const args = ["-sDEVICE=pdfwrite", "-dNOPAUSE", "-dBATCH", "-dSAFER", "-dDetectDuplicateImages=true"];
  for (const k of ["Color", "Gray"]) {
    args.push(`-dDownsample${k}Images=${dpi > 0}`);
    if (dpi) args.push(`-d${k}ImageDownsampleType=/Bicubic`, `-d${k}ImageResolution=${dpi}`, `-d${k}ImageDownsampleThreshold=1.1`);
  }
  if (q) args.push("-dPassThroughJPEGImages=false", "-dPassThroughJPXImages=false");
  if (gray) args.push("-sColorConversionStrategy=Gray", "-dProcessColorModel=/DeviceGray");
  args.push(...secret(password), "-sOutputFile=/out.pdf");
  if (q) args.push("-c", jpeg(q), "-f");
  args.push("/in.pdf");

  let code;
  try {
    code = gs.callMain(args);
  } catch (err) {
    if (locked) return { locked };
    throw err;
  }
  if (locked) return { locked };
  if (code !== 0 || total === 0) throw new Error("unreadable");
  return { out: gs.FS.readFile("/out.pdf"), pages: total, damaged };
}

/**
 * Finds the gentlest step whose result is small enough, by halving the range.
 * One extra try between the two closest steps avoids shrinking much more than was asked.
 */
async function compress(bytes, targetBytes, options) {
  let pass = 0;
  let best; // gentlest result that meets the target
  let smallest;
  const run = async (step) => {
    pass++;
    const r = await compressOnce(bytes, step, options, (page, total) => postMessage({ type: "progress", pass, page, total }));
    if (r.locked) return r;
    if (!smallest || r.out.length < smallest.out.length) smallest = { ...r, step };
    if (r.out.length <= targetBytes && (!best || r.out.length > best.out.length)) best = { ...r, step };
    return r;
  };

  let low = 0;
  let high = STEPS.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    const r = await run(STEPS[mid]);
    if (r.locked) return r;
    if (r.out.length <= targetBytes) high = mid - 1;
    else low = mid + 1;
  }

  // If that shrank much more than asked, narrow the gap between it and the step that was too big.
  let tooBig = STEPS[low - 1];
  for (let i = 0; i < 2 && best && tooBig && best.out.length < targetBytes * 0.85; i++) {
    const between = (a, b) => Math.sqrt(a * b);
    const mid = tooBig.q
      ? { dpi: Math.round(between(tooBig.dpi, best.step.dpi)), q: Number(between(tooBig.q, best.step.q).toFixed(3)) }
      : { dpi: 1200, q: 0.02 }; // between "pictures untouched" and the first re-encode
    const r = await run(mid);
    if (r.out.length > targetBytes) tooBig = mid;
    if (!tooBig.q) break;
  }
  return best ?? smallest;
}

async function countPages(bytes, password) {
  const lines = [];
  const gs = await engine(bytes, (line) => lines.push(line));
  try {
    gs.callMain(["-dNODISPLAY", "-dQUIET", "-dBATCH", "-dNOPAUSE", "--permit-file-read=/in.pdf", ...secret(password),
      "-c", "(/in.pdf) (r) file runpdfbegin pdfpagecount = quit"]);
  } catch {
    // judged from the output below
  }
  if (lines.some(isLocked)) return { locked: true };
  const count = Number(lines.find((l) => /^\d+$/.test(l.trim())) ?? 0);
  if (!count) throw new Error("unreadable");
  return { count };
}

/** Draws one page as a picture, for the before and after view. */
async function render(bytes, page, password) {
  const gs = await engine(bytes);
  gs.callMain(["-sDEVICE=png16m", "-r130", "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4", "-dNOPAUSE", "-dBATCH", "-dSAFER",
    `-dFirstPage=${page}`, `-dLastPage=${page}`, ...secret(password), "-sOutputFile=/page.png", "/in.pdf"]);
  return new Blob([gs.FS.readFile("/page.png")], { type: "image/png" });
}

const read = async (blob) => new Uint8Array(await blob.arrayBuffer());

onmessage = async ({ data }) => {
  const { mode, file, output, password } = data;
  try {
    if (mode === "preview") {
      const bytes = await read(file);
      if (data.needCount) {
        const { count, locked } = await countPages(bytes, password);
        if (locked) return postMessage({ type: "password" });
        postMessage({ type: "pages", count });
      }
      if (data.needBefore) postMessage({ type: "before", image: await render(bytes, data.page, password) });
      // The compressed copy never has a password.
      if (output) postMessage({ type: "after", image: await render(await read(output), data.page) });
      return postMessage({ type: "shown" });
    }

    const result = await compress(await read(file), data.targetBytes, { gray: data.gray, password });
    if (result.locked) return postMessage({ type: "password" });
    const blob = new Blob([result.out], { type: "application/pdf" });
    postMessage({ type: "done", blob, pages: result.pages, damaged: result.damaged });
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
