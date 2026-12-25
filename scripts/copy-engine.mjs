// Copies the Ghostscript engine and our worker into public/ so the browser can load them.
import { copyFileSync, mkdirSync } from "node:fs";

const out = "public/engine";
mkdirSync(out, { recursive: true });
for (const f of ["gs.js", "gs.wasm"]) copyFileSync(`node_modules/@okathira/ghostpdl-wasm/dist/${f}`, `${out}/${f}`);
copyFileSync("engine-src/worker.js", `${out}/worker.js`);
