"use client";

import { useState } from "react";
import { formatBytes, outputName } from "@/lib/format";
import type { Job, Level, Settings } from "@/lib/types";

export const LEVELS: { id: Level; name: string; hint: string }[] = [
  { id: "light", name: "Light", hint: "Sharp enough to print" },
  { id: "balanced", name: "Balanced", hint: "Reading and email" },
  { id: "strong", name: "Strong", hint: "Softer images" },
  { id: "extreme", name: "Tightest", hint: "Visibly blurry" },
];

const smaller = (size: number, from: number) => {
  const percent = Math.min(Math.round((1 - size / from) * 100), 99);
  return percent < 1 ? "no gain" : `${percent}% smaller`;
};

type Props = {
  job: Job;
  settings: Settings;
  running: boolean;
  onLevel: (level: Level) => void;
  onUnlock: (password: string) => void;
};

export function Stage({ job, settings, running, onLevel, onUnlock }: Props) {
  const [password, setPassword] = useState("");
  const estimate = job.estimates[settings.gray ? "gray" : "color"];
  const target = settings.useTarget ? Number(settings.targetMB) * 1024 * 1024 : 0;
  const fit = target ? LEVELS.find((l) => (estimate?.[l.id] ?? Infinity) <= target)?.id : undefined;
  const chosen = target ? fit : settings.level;
  const done = job.status === "done" && job.blob;
  const locked = job.status === "password";
  const broken = job.status === "error";

  return (
    <>
      <div className="stage-head">
        <h1 title={job.file.name}>{job.file.name}</h1>
        <p>{formatBytes(job.file.size)}{job.pages ? ` · ${job.pages} ${job.pages === 1 ? "page" : "pages"}` : ""}</p>
      </div>

      {done && (
        <div className="result">
          <p>
            <b>{formatBytes(job.blob!.size)}</b>
            {!job.kept && <em>{smaller(job.blob!.size, job.file.size)}</em>}
            <span>{LEVELS.find((l) => l.id === job.level)?.name} result</span>
          </p>
          <a className="btn" href={job.url} target="_blank" rel="noreferrer">Preview</a>
          <a className="btn primary" href={job.url} download={job.kept ? job.file.name : outputName(job.file.name)}>Download</a>
        </div>
      )}

      {job.status === "working" && (
        <div className="result" role="status">
          <p><b>{job.total ? `Page ${job.page} of ${job.total}` : "Opening…"}</b></p>
          <progress max={job.total || 1} value={job.total ? job.page : undefined} />
        </div>
      )}

      {job.note && <p className={`note ${locked || broken ? "bad" : ""}`}>{job.note}</p>}

      {locked && (
        <form className="unlock" onSubmit={(e) => { e.preventDefault(); onUnlock(password); }}>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="PDF password" required />
          <button className="btn primary" type="submit">Unlock</button>
        </form>
      )}

      {!locked && !broken && (
        <fieldset className="levels" disabled={running}>
          <legend>
            Estimated size after compression
            {!estimate?.complete && job.status !== "working" && <i>measuring sample pages…</i>}
          </legend>
          {LEVELS.map((l) => {
            const size = estimate?.[l.id];
            return (
              <label key={l.id} className={chosen === l.id ? "on" : ""}>
                <input type="radio" name="level" checked={chosen === l.id} disabled={!!target} onChange={() => onLevel(l.id)} />
                <span className="name"><b>{l.name}</b><small>{l.hint}</small></span>
                <span className="meter">
                  {size !== undefined && <span style={{ width: `${Math.max((size / job.file.size) * 100, 1.5)}%` }} />}
                </span>
                <span className="size">
                  {size !== undefined ? <><b>≈ {formatBytes(size)}</b><small>{smaller(size, job.file.size)}</small></> : <small>{estimate?.complete ? "not available" : "…"}</small>}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {!locked && !broken && (
        <p className="fine">
          {target && estimate?.complete && !fit
            ? "No level is expected to reach that size. The smallest result will be kept."
            : "Estimates come from a few sample pages, so the real size can differ."}
        </p>
      )}
    </>
  );
}
