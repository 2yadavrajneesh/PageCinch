# PageCinch

Compress large PDFs (200 MB and beyond) in the browser. Files are never uploaded.
Built with Next.js and [Ghostscript WebAssembly](https://github.com/okathira/ghostpdl-wasm).

## Features
- One-screen layout with light and dark themes
- Choose how much smaller (10-90%) or a size limit in MB; one quick try by default, or exact matching with several tries
- Before and after view of any page, with zoom
- Black and white option
- Up to 10 files at a time, compressed one by one; ZIP download
- Files and results stay in the browser for 24 hours, so a refresh does not lose them (passwords are never stored)
- Password-protected PDFs (the output has no password)

- Installs as an app (Install button or Add to Home Screen) and works offline after its first online open.

- One-tap size presets, a Share button where the browser allows it, and sampling of a few pages to choose the setting.

- Detects image PDFs (scans, photos) and, when normal compression falls short, redraws their pages as images. PDFs with text keep their text.

- For image PDFs: Sharp, Balanced or Smallest; black-and-white pages are stored with fax (Group 4) coding.
- Rename before download, zoom buttons and a before/after slider.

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
