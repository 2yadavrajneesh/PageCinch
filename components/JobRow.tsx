"use client";

import { useState } from "react";
import { formatBytes, outputName } from "@/lib/format";
import type { Job } from "@/lib/types";

type Props = { job: Job; onRemove: () => void; onUnlock: (password: string) => void };

export function JobRow({ job, onRemove, onUnlock }: Props) {
  const [password, setPassword] = useState("");
  const done = job.status === "done" && job.blob;
  const ratio = done ? job.blob!.size / job.file.size : 1;
  const saved = Math.round((1 - ratio) * 100);
  const progress = job.total ? (job.page ?? 0) / job.total : 0;

  return (
    <li className={`job ${job.status}`}>
      <div className="job-head">
        <span className="job-name" title={job.file.name}>{job.file.name}</span>
        <button className="x" onClick={onRemove} aria-label={`Remove ${job.file.name}`}>✕</button>
      </div>

      {/* The belt: it tightens to the new size. */}
      <div className="belt">
        <div className="strap" style={{ width: `${Math.max(ratio * 100, 2)}%` }}>
          {job.status === "working" && <i style={{ width: `${progress * 100}%` }} />}
        </div>
      </div>

      <div className="job-foot">
        <span className="sizes">
          {formatBytes(job.file.size)}
          {done && <> → <b>{formatBytes(job.blob!.size)}</b></>}
          {done && !job.kept && <em>{saved < 1 ? "under 1%" : `${saved}%`} smaller</em>}
        </span>
        <span className="status" role="status">
          {job.status === "waiting" && "Ready"}
          {job.status === "working" && (job.total ? `Page ${job.page} of ${job.total}` : "Opening…")}
        </span>
        {done && (
          <span className="actions">
            <a href={job.url} target="_blank" rel="noreferrer">Preview</a>
            <a className="get" href={job.url} download={job.kept ? job.file.name : outputName(job.file.name)}>Download</a>
          </span>
        )}
      </div>

      {job.note && <p className="note">{job.note}</p>}

      {job.status === "password" && (
        <form className="unlock" onSubmit={(e) => { e.preventDefault(); onUnlock(password); }}>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="PDF password" required />
          <button type="submit">Unlock</button>
        </form>
      )}
    </li>
  );
}
