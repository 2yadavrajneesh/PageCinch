// Copies the Ghostscript engine and our worker into public/ so the browser can load them.
import { copyFileSync, cpSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";

const out = "public/engine";
mkdirSync(out, { recursive: true });
for (const f of ["gs.js", "gs.wasm"]) copyFileSync(`node_modules/@okathira/ghostpdl-wasm/dist/${f}`, `${out}/${f}`);
copyFileSync("engine-src/worker.js", `${out}/worker.js`);

// PDF.js draws the page previews.
mkdirSync("public/pdfjs", { recursive: true });
copyFileSync("node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs", "public/pdfjs/worker.mjs");
for (const dir of ["cmaps", "standard_fonts", "wasm"]) cpSync(`node_modules/pdfjs-dist/${dir}`, `public/pdfjs/${dir}`, { recursive: true });

// The files the installed app saves for offline use (see lib/offline.ts).
const files = ["engine", "pdfjs"].flatMap((dir) =>
  readdirSync(`public/${dir}`, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => `${f.parentPath}/${f.name}`.replace(/^public/, "")),
);
writeFileSync("public/precache.json", JSON.stringify(files));
