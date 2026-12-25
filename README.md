# PageCinch

Compress large PDFs (200 MB and beyond) in the browser. Files are never uploaded.
Built with Next.js and [Ghostscript WebAssembly](https://github.com/okathira/ghostpdl-wasm).

## Features
- One-screen layout with light and dark themes
- Four compression levels, or "fit under N MB"
- Estimated output size for each level, measured from sample pages before you compress
- Black and white option
- Several files at once, processed one by one; ZIP download
- Page-by-page progress and cancel
- Password-protected PDFs (the output has no password)

## Run
```bash
npm install
npm run dev     # http://localhost:3000
```
`npm run build` copies the engine into `public/engine/` and builds the app. No environment variables are needed, and Vercel deploys it as is.

## Limits
Memory on the visitor's device is the limit. A 500 MB image-only test file compressed in desktop Chrome
on a 2-core, 7 GB Linux machine; phones may fail on large files. Compression voids digital signatures.

## License
AGPL-3.0-or-later, as required by Ghostscript. If you host a modified copy, publish its source.
