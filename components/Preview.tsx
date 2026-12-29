"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";
import { useEffect, useRef, useState, type PointerEvent } from "react";
import { formatBytes } from "@/lib/format";
import type { Job } from "@/lib/types";

/** Opens a PDF with PDF.js, which reads pages only as they are asked for. */
function usePdf(blob: Blob | undefined, password: string | undefined, onLocked?: () => void) {
  const [state, setState] = useState<{ blob?: Blob; doc?: PDFDocumentProxy; failed?: boolean }>({});
  const locked = useRef(onLocked);
  locked.current = onLocked;

  useEffect(() => {
    if (!blob) return;
    let gone = false;
    let close = () => {};
    (async () => {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs"); // also runs in older browsers
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdfjs/worker.mjs";
      const url = URL.createObjectURL(blob);
      const task = pdfjs.getDocument({
        url,
        password,
        cMapUrl: "/pdfjs/cmaps/",
        cMapPacked: true,
        standardFontDataUrl: "/pdfjs/standard_fonts/",
        wasmUrl: "/pdfjs/wasm/",
      });
      close = () => {
        URL.revokeObjectURL(url);
        task.destroy();
      };
      if (gone) return close();
      try {
        const doc = await task.promise;
        if (!gone) setState({ blob, doc });
      } catch (err) {
        if (gone) return;
        if ((err as Error).name === "PasswordException") locked.current?.();
        else setState({ blob, failed: true });
      }
    })().catch(() => !gone && setState({ blob, failed: true }));
    return () => {
      gone = true;
      close();
    };
  }, [blob, password]);

  return blob && state.blob === blob ? state : {};
}

type PaneProps = {
  title: string;
  doc?: PDFDocumentProxy;
  page: number;
  empty: string;
  size?: string;
  zoom: number;
  spot: string;
  onZoom: () => void;
  onMove: (e: PointerEvent<HTMLDivElement>) => void;
};

function Pane({ title, size, doc, page, empty, zoom, spot, onZoom, onMove, active }: PaneProps & { active: boolean }) {
  const holder = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ doc: PDFDocumentProxy; page: number; failed?: boolean }>();
  const current = shown && shown.doc === doc && shown.page === page ? shown : undefined;

  useEffect(() => {
    if (!doc || page > doc.numPages) return;
    let gone = false;
    let cancel = () => {};
    (async () => {
      const source = await doc.getPage(page);
      const base = source.getViewport({ scale: 1 });
      // A bounded size keeps very large pages light.
      const viewport = source.getViewport({ scale: 1800 / Math.max(base.width, base.height) });
      const canvas = document.createElement("canvas");
      canvas.width = Math.ceil(viewport.width);
      canvas.height = Math.ceil(viewport.height);
      const render = source.render({ canvas, viewport });
      cancel = () => render.cancel();
      if (gone) cancel(); // still awaited, so the rejection is caught below
      await render.promise;
      if (gone) return;
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", `${title}, page ${page}`);
      holder.current?.replaceChildren(canvas);
      setShown({ doc, page });
    })().catch(() => !gone && setShown({ doc, page, failed: true }));
    return () => {
      gone = true;
      cancel();
    };
  }, [doc, page, title]);

  return (
    <figure className={active ? "active" : ""}>
      <figcaption>{title}{size && <small>{size}</small>}</figcaption>
      <div className={`sheet ${zoom > 1 ? "zoomed" : ""}`} onPointerMove={onMove} onClick={onZoom}>
        <div ref={holder} hidden={!current || current.failed} style={{ ["--spot" as string]: spot, ["--zoom" as string]: zoom }} />
        {(!current || current.failed) && <p>{current?.failed ? "This page cannot be previewed" : empty}</p>}
      </div>
    </figure>
  );
}

/** The same page before and after, so quality can be judged before downloading. */
export function Preview({ job, onChange }: { job: Job; onChange: (change: Partial<Job>) => void }) {
  const [page, setPage] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [spot, setSpot] = useState("50% 50%");
  const output = job.status === "done" && !job.kept ? job.blob : undefined;
  // Narrow screens show one side at a time: the new result as soon as there is one.
  const [view, setView] = useState<"before" | "after">("before");
  useEffect(() => setView(output ? "after" : "before"), [output]);
  // The slider lays the two on top of each other: original left of the handle, compressed right.
  const [slider, setSlider] = useState(false);
  const [split, setSplit] = useState(50);
  const sliding = slider && !!output;
  const drag = (e: PointerEvent<HTMLDivElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const box = e.currentTarget.parentElement!.getBoundingClientRect();
    setSplit(Math.min(Math.max(((e.clientX - box.left) / box.width) * 100, 0), 100));
  };

  const before = usePdf(job.status === "password" ? undefined : job.file, job.password, () =>
    onChange({ status: "password", note: job.password ? "That password did not work." : "This PDF is locked." }),
  );
  const after = usePdf(output, undefined);
  const pages = before.doc?.numPages ?? job.pages;
  const [typed, setTyped] = useState<string | null>(null); // the page box while being edited
  const goTo = (n: number) => pages && setPage(Math.min(Math.max(Math.round(n), 1), pages));
  const jump = () => {
    if (typed?.trim() && Number.isFinite(Number(typed))) goTo(Number(typed));
    setTyped(null);
  };

  // Left and right arrows turn pages, unless a control that uses them has the focus.
  useEffect(() => {
    if (!pages) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      if ((e.target as Element).closest?.("input, textarea, select, dialog, [popover], [role=slider]")) return;
      e.preventDefault();
      setPage((p) => Math.min(Math.max(p + (e.key === "ArrowRight" ? 1 : -1), 1), pages));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pages]);

  const pan = (e: PointerEvent<HTMLDivElement>) => {
    if (zoom === 1) return;
    const box = e.currentTarget.getBoundingClientRect();
    setSpot(`${((e.clientX - box.left) / box.width) * 100}% ${((e.clientY - box.top) / box.height) * 100}%`);
  };
  const shared = { page, zoom, spot, onMove: pan, onZoom: () => setZoom((z) => (z > 1 ? 1 : 3)) };

  return (
    <section className="preview">
      {output && (
        // Nothing to switch between until there is a result.
        <div className="tabs" role="group" aria-label="Preview view">
          <button className="wide-only" aria-pressed={!sliding} onClick={() => setSlider(false)}>Side by side</button>
          <button className="narrow-only" aria-pressed={!sliding && view === "before"} onClick={() => { setSlider(false); setView("before"); }}>
            Original <small>{formatBytes(job.file.size)}</small>
          </button>
          <button className="narrow-only" aria-pressed={!sliding && view === "after"} onClick={() => { setSlider(false); setView("after"); }}>
            Compressed <small>{formatBytes(output.size)}</small>
          </button>
          <button aria-pressed={sliding} onClick={() => setSlider(true)}>
            Slider <small className="narrow-only">Compare</small>
          </button>
        </div>
      )}
      <div className={`panes ${sliding ? "sliding" : ""}`} style={{ ["--split" as string]: `${split}%` }}>
        <Pane title="Original" size={formatBytes(job.file.size)} active={view === "before"} doc={before.doc} {...shared}
          empty={job.status === "password" ? "No preview" : before.failed ? "This file cannot be previewed" : "Drawing page…"} />
        <Pane title="Compressed" size={output && formatBytes(output.size)} active={view === "after"} doc={after.doc} {...shared}
          empty={
            job.kept ? "Same as the original"
              : output ? (after.failed ? "This file cannot be previewed" : "Drawing page…")
              : job.status === "working" ? "Compressing…" : "Compress to compare"
          } />
        {sliding && (
          <>
            <span className="tag left">Original</span>
            <span className="tag right">Compressed</span>
            <div className="divider" role="slider" tabIndex={0} aria-label="Compare before and after"
              aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(split)}
              onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)} onPointerMove={drag}
              onKeyDown={(e) => {
                const step = e.key === "ArrowLeft" ? -5 : e.key === "ArrowRight" ? 5 : 0;
                if (step) setSplit((s) => Math.min(Math.max(s + step, 0), 100));
              }}>
              <span>
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M9 7l-5 5 5 5M15 7l5 5-5 5" />
                </svg>
              </span>
            </div>
          </>
        )}
      </div>
      <div className="pager">
        <button className="btn" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page">‹</button>
        <form onSubmit={(e) => { e.preventDefault(); jump(); }}>
          <input type="text" inputMode="numeric" enterKeyHint="go" aria-label="Page number" disabled={!pages}
            value={typed ?? page} style={{ width: `${Math.max(String(pages ?? 1).length, 2) + 2}ch` }}
            onFocus={(e) => e.target.select()} onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))} onBlur={jump} />
          {pages ? `/ ${pages}` : ""}
        </form>
        <button className="btn" disabled={!pages || page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page">›</button>
        <span className="rule" aria-hidden="true" />
        <button className="btn" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom((z) => Math.max(z - 1, 1))}>−</button>
        <button className="btn" aria-label="Zoom in" disabled={zoom >= 6 || !before.doc} onClick={() => setZoom((z) => Math.min(z + 1, 6))}>+</button>
      </div>
    </section>
  );
}
