// Runs Ghostscript off the main thread. One worker makes one engine run and is then
// terminated, which is the only dependable way to give its memory back.
import load from "./gs.js";

const isLocked = (line) => /requires a password|Password did not work/i.test(line);
const isMemory = (text) => /VMerror|out of memory|memory access|allocat|OOM|insufficient memory/i.test(text);
const secret = (password) => (password ? [`-sPDFPassword=${password}`] : []);

let lines = []; // the engine's recent messages, for error reports

async function engine(file, onLine = () => {}) {
  const print = (line) => {
    lines.push(line);
    if (lines.length > 200) lines.shift();
    onLine(line);
  };
  const gs = await load({ locateFile: () => new URL("./gs.wasm", import.meta.url).href, print, printErr: print });
  gs.FS.writeFile("/in.pdf", new Uint8Array(await file.arrayBuffer()), { canOwn: true });
  return gs;
}

function jpeg(q) {
  const sampling = q > 0.5 ? "/HSamples [2 1 1 2] /VSamples [2 1 1 2]" : "/HSamples [1 1 1 1] /VSamples [1 1 1 1]";
  const dict = `<< /QFactor ${q} /Blend 1 /ColorTransform 1 ${sampling} >>`;
  const keys = ["ColorACSImageDict", "ColorImageDict", "GrayACSImageDict", "GrayImageDict"];
  return `<< ${keys.map((k) => `/${k} ${dict}`).join(" ")} >> setdistillerparams`;
}

async function compress({ file, step: { dpi, q }, gray, password }) {
  let total = 0;
  let done = 0;
  let locked = false;
  let damaged = false;
  const gs = await engine(file, (line) => {
    const range = /^Processing pages (\d+) through (\d+)/.exec(line);
    if (range) total = Number(range[2]);
    if (/^Page \d+/.test(line)) postMessage({ type: "progress", page: ++done, total });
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
    if (locked) return { type: "password" };
    throw err;
  }
  if (locked) return { type: "password" };
  if (code !== 0 || total === 0) throw new Error(`exit code ${code}`);
  return { type: "done", blob: new Blob([gs.FS.readFile("/out.pdf")], { type: "application/pdf" }), pages: total, damaged };
}

async function count({ file, password }) {
  let pages = 0;
  let locked = false;
  const gs = await engine(file, (line) => {
    if (isLocked(line)) locked = true;
    if (/^\d+$/.test(line.trim())) pages ||= Number(line);
  });
  try {
    gs.callMain(["-dNODISPLAY", "-dQUIET", "-dBATCH", "-dNOPAUSE", "--permit-file-read=/in.pdf", ...secret(password),
      "-c", "(/in.pdf) (r) file runpdfbegin pdfpagecount = quit"]);
  } catch {
    // judged from the output
  }
  if (locked) return { type: "password" };
  if (!pages) throw new Error("no pages found");
  return { type: "done", pages };
}

/** Draws one page as a picture. The size is fixed, so very large pages cannot exhaust memory. */
async function render({ file, page, password }) {
  const gs = await engine(file);
  gs.callMain(["-sDEVICE=png16m", "-g1200x1600", "-dPDFFitPage", "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4",
    "-dNOPAUSE", "-dBATCH", "-dSAFER", `-dFirstPage=${page}`, `-dLastPage=${page}`, ...secret(password),
    "-sOutputFile=/page.png", "/in.pdf"]);
  return { type: "done", image: new Blob([gs.FS.readFile("/page.png")], { type: "image/png" }) };
}

onmessage = async ({ data }) => {
  try {
    postMessage(await { compress, count, render }[data.task](data));
  } catch (err) {
    const problem = lines.findLast((l) => /error|unable|fail/i.test(l)) ?? "";
    const detail = `${err?.message ?? err} ${problem}`.trim().slice(0, 200);
    postMessage({ type: "error", memory: isMemory(`${detail} ${lines.join(" ")}`), detail });
  }
};
