"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import type { Job } from "@/lib/types";

type Props = { job: Job; paused: boolean; onChange: (change: Partial<Job>) => void };

/** The same page before and after, so quality can be judged before downloading. */
export function Preview({ job, paused, onChange }: Props) {
  const [page, setPage] = useState(1);
  const [before, setBefore] = useState<{ page: number; url: string }>();
  const [after, setAfter] = useState<{ page: number; blob: Blob; url: string }>();
  const [zoom, setZoom] = useState(false);
  const [spot, setSpot] = useState("50% 50%");
  const change = useRef(onChange);
  change.current = onChange;
  const output = job.status === "done" && !job.kept ? job.blob : undefined;
  const blocked = job.status === "password" || job.status === "error";

  const needBefore = before?.page !== page;
  const needAfter = !!output && (after?.page !== page || after.blob !== output);

  useEffect(() => {
    if (paused || blocked || (!needBefore && !needAfter && job.pages)) return;
    const w = new Worker("/engine/worker.js", { type: "module" });
    w.onmessage = ({ data }) => {
      if (data.type === "pages") change.current({ pages: data.count });
      else if (data.type === "before") setBefore({ page, url: URL.createObjectURL(data.image) });
      else if (data.type === "after") setAfter({ page, blob: output!, url: URL.createObjectURL(data.image) });
      else {
        if (data.type === "password")
          change.current({ status: "password", note: job.password ? "That password did not work." : "This PDF is locked." });
        if (data.type === "error") change.current({ status: "error", note: data.message });
        w.terminate();
      }
    };
    w.postMessage({ mode: "preview", file: job.file, output: needAfter ? output : undefined, page, password: job.password,
      needCount: !job.pages, needBefore });
    return () => w.terminate();
    // Restarts only when what should be on screen changes, not as each picture arrives.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [job.file, job.password, output, page, paused, blocked]);

  useEffect(() => () => { if (before) URL.revokeObjectURL(before.url); }, [before]);
  useEffect(() => () => { if (after) URL.revokeObjectURL(after.url); }, [after]);

  const pan = (e: PointerEvent<HTMLDivElement>) => {
    if (!zoom) return;
    const box = e.currentTarget.getBoundingClientRect();
    setSpot(`${((e.clientX - box.left) / box.width) * 100}% ${((e.clientY - box.top) / box.height) * 100}%`);
  };

  const pane = (title: string, url: string | undefined, empty: string) => (
    <figure>
      <figcaption>{title}</figcaption>
      <div className={`sheet ${zoom ? "zoomed" : ""}`} onPointerMove={pan} onClick={() => setZoom((z) => !z)}>
        {url ? <img src={url} alt={`${title}, page ${page}`} style={{ transformOrigin: spot }} /> : <p>{empty}</p>}
      </div>
    </figure>
  );

  return (
    <section className="preview">
      <div className="panes">
        {pane("Original", !needBefore ? before?.url : undefined, blocked ? "No preview" : paused ? "Compressing…" : "Drawing page…")}
        {pane(
          "Compressed",
          output && !needAfter ? after?.url : undefined,
          job.kept ? "Same as the original" : output ? "Drawing page…" : job.status === "working" ? "Compressing…" : "Compress to compare",
        )}
      </div>
      <div className="pager">
        <button className="btn" disabled={page <= 1 || paused} onClick={() => setPage(page - 1)} aria-label="Previous page">‹</button>
        <span>Page {page}{job.pages ? ` of ${job.pages}` : ""}</span>
        <button className="btn" disabled={!job.pages || page >= job.pages || paused} onClick={() => setPage(page + 1)} aria-label="Next page">›</button>
        <small>Click a page to zoom</small>
      </div>
    </section>
  );
}
