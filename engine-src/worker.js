// Runs Ghostscript off the main thread. One worker handles one file, then is discarded.
import load from "./gs.js";

const LEVELS = {
  light: { preset: "printer", dpi: 220 },
  balanced: { preset: "ebook", dpi: 130 },
  strong: { preset: "screen", dpi: 80 },
  extreme: { preset: "screen", dpi: 50 },
};
const ORDER = ["light", "balanced", "strong", "extreme"];

async function pass(file, level, { gray, password }) {
  const { preset, dpi } = LEVELS[level];
  let total = 0;
  let needsPassword = false;
  let damaged = false;
  const read = (line) => {
    const range = /^Processing pages (\d+) through (\d+)/.exec(line);
    if (range) total = Number(range[2]);
    const page = /^Page (\d+)/.exec(line);
    if (page) postMessage({ type: "progress", page: Number(page[1]), total, level });
    if (/requires a password|Password did not work/i.test(line)) needsPassword = true;
    if (/had errors that were repaired or ignored/i.test(line)) damaged = true;
  };

  const gs = await load({ locateFile: () => new URL("./gs.wasm", import.meta.url).href, print: read, printErr: read });
  gs.FS.writeFile("/in.pdf", new Uint8Array(await file.arrayBuffer()), { canOwn: true });

  const args = [
    "-sDEVICE=pdfwrite", "-dNOPAUSE", "-dBATCH", "-dSAFER",
    `-dPDFSETTINGS=/${preset}`,
    "-dDetectDuplicateImages=true",
    ...["Color", "Gray"].flatMap((k) => [
      `-dDownsample${k}Images=true`,
      `-d${k}ImageDownsampleType=/Bicubic`,
      `-d${k}ImageResolution=${dpi}`,
      `-d${k}ImageDownsampleThreshold=1.1`,
    ]),
  ];
  if (gray) args.push("-sColorConversionStrategy=Gray", "-dProcessColorModel=/DeviceGray");
  if (password) args.push(`-sPDFPassword=${password}`);
  args.push("-sOutputFile=/out.pdf", "/in.pdf");

  let code;
  try {
    code = gs.callMain(args);
  } catch (err) {
    if (needsPassword) return { needsPassword };
    throw err;
  }
  if (needsPassword) return { needsPassword };
  if (code !== 0 || total === 0) throw new Error("unreadable");
  return { bytes: gs.FS.readFile("/out.pdf"), pages: total, damaged };
}

onmessage = async ({ data: { file, level, targetBytes, gray, password } }) => {
  try {
    // With a target size, start gentle and tighten until the result fits.
    const levels = targetBytes ? ORDER : [level];
    let best;
    for (const current of levels) {
      const result = await pass(file, current, { gray, password });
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
