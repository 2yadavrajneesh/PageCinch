// Copies the Ghostscript engine, pdf-lib and our worker into public/ so the browser can load them.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/engine";
mkdirSync(out, { recursive: true });
for (const f of ["gs.js", "gs.wasm"]) copyFileSync(`node_modules/@okathira/ghostpdl-wasm/dist/${f}`, `${out}/${f}`);
copyFileSync("node_modules/pdf-lib/dist/pdf-lib.esm.min.js", `${out}/pdf-lib.js`);
copyFileSync("engine-src/worker.js", `${out}/worker.js`);
