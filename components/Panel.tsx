"use client";

import { useState } from "react";
import { defaultName, downloadName, formatBytes, formatTimeLeft } from "@/lib/format";
import { DEFAULTS, targetBytes, type Job, type Settings } from "@/lib/types";
import { Share } from "./Share";

// Aimed a little under each limit, since sites count a megabyte differently.
const PRESETS = [
  { name: "Email", size: "25 MB", mb: "24" },
  { name: "Form", size: "2 MB", mb: "1.9" },
  { name: "Form", size: "500 KB", mb: "0.47" },
];

type Props = {
  job: Job;
  settings: Settings;
  onSettings: (change: Partial<Settings>) => void;
  running: boolean;
  others: number; // files waiting besides this one
  onStart: (all: boolean) => void;
  onCancel: () => void;
  onUnlock: (password: string) => void;
  onPictures: () => void;
  onRename: (name: string) => void;
  inert?: boolean; // behind the open file list
};

const QUALITIES = [
  { value: "sharp", label: "Sharp", hint: "Sharpest pages. The size goal is not used." },
  { value: "balanced", label: "Balanced", hint: "The sharpest that fits your goal." },
  { value: "small", label: "Smallest", hint: "Smallest file. The size goal is not used." },
] as const;

const KINDS = {
  image: "Image PDF (scans or photos)",
  text: "Text PDF. Text stays selectable.",
  mixed: "Text and images. Text stays selectable.",
};

export function Panel({ job, settings, onSettings, running, others, onStart, onCancel, onUnlock, onPictures, onRename, inert }: Props) {
  const [password, setPassword] = useState("");
  const [open, setOpen] = useState(false); // all options, on phones only
  const target = targetBytes(settings, job.file.size);
  const done = job.status === "done" && job.blob;
  const saved = done ? Math.round((1 - job.blob!.size / job.file.size) * 100) : 0;
  const usable = target > 0 && job.status !== "password";

  return (
    <div className={`panel ${open ? "open" : ""} ${done ? "done" : ""}`} inert={inert}>
      <div className="controls">
        <div className="quick">
          {!open && (settings.goal === "percent" || PRESETS.some((p) => p.mb === settings.targetMB) ? (
            [25, 50, 75].map((p) => (
              <button key={p} className="btn" disabled={running} aria-pressed={settings.goal === "percent" && settings.percent === p}
                onClick={() => onSettings({ goal: "percent", percent: p })}>{p}%</button>
            ))
          ) : (
            <button className="btn summary" onClick={() => setOpen(true)}>Under {settings.targetMB || "?"} MB</button>
          ))}
          <button className="btn more" aria-expanded={open} onClick={() => setOpen(!open)}>
            <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
              <path d="M4 7h9M19 7h1M4 17h1M11 17h9" />
              <circle cx="16" cy="7" r="2.6" />
              <circle cx="8" cy="17" r="2.6" />
            </svg>
            {open ? "Hide options" : settings.goal === "percent" && ![25, 50, 75].includes(settings.percent) ? `${settings.percent}%` : "More"}
            <svg className="chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 15l6-6 6 6" />
            </svg>
          </button>
          {open && (
            <button className="btn reset" disabled={running} onClick={() => onSettings(DEFAULTS)} aria-label="Reset to default" title="Reset to default">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
          )}
        </div>
        <div className="presets" role="group" aria-label="Size presets">
          {PRESETS.map(({ name, size, mb }) => (
            <button key={mb} className="btn" disabled={running} aria-pressed={settings.goal === "size" && settings.targetMB === mb}
              onClick={() => onSettings({ goal: "size", targetMB: mb })}>
              <small>{name}</small> {size}
            </button>
          ))}
        </div>
        {job.kind === "image" && (
          <div className="quality">
            <div className="switch" role="group" aria-label="Picture quality">
              {QUALITIES.map(({ value, label }) => (
                <button key={value} disabled={running} aria-pressed={(settings.quality ?? "balanced") === value}
                  onClick={() => onSettings({ quality: value })}>{label}</button>
              ))}
            </div>
            <small>{QUALITIES.find((q) => q.value === (settings.quality ?? "balanced"))!.hint}</small>
          </div>
        )}
        <fieldset disabled={running}>
          <div className="switch" role="group" aria-label="Set the goal by">
            <button aria-pressed={settings.goal === "percent"} onClick={() => onSettings({ goal: "percent" })}>By percent</button>
            <button aria-pressed={settings.goal === "size"} onClick={() => onSettings({ goal: "size" })}>By size</button>
          </div>

          {settings.goal === "percent" ? (
            <>
              <label className="big" htmlFor="percent">{settings.percent}% <span>smaller</span></label>
              <input id="percent" type="range" min="10" max="90" step="5" value={settings.percent}
                onChange={(e) => onSettings({ percent: Number(e.target.value) })} />
              <div className="chips">
                {[25, 50, 75].map((p) => (
                  <button key={p} aria-pressed={settings.percent === p} onClick={() => onSettings({ percent: p })}>{p}%</button>
                ))}
              </div>
            </>
          ) : (
            <label className="big size">
              Under
              <input type="number" min="0.1" step="any" value={settings.targetMB} onChange={(e) => onSettings({ targetMB: e.target.value })} />
              MB
            </label>
          )}

          <p className="goal">
            {target >= job.file.size ? `Already under ${formatBytes(target)}` : (
              <><span className="wide">Goal: </span>{formatBytes(target)} or less<span className="wide">, from {formatBytes(job.file.size)}</span></>
            )}
          </p>
          <label className="check">
            <input type="checkbox" checked={settings.gray} onChange={(e) => onSettings({ gray: e.target.checked })} />
            Black and white
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.exact} onChange={(e) => onSettings({ exact: e.target.checked })} />
            <span>
              <span className="wide">Match the goal exactly <small>(slower, several tries)</small></span>
              <span className="narrow">Exact goal</span>
            </span>
          </label>
        </fieldset>
      </div>

      <div className="outcome">
        {job.kind && !done && job.status !== "working" && <p className="kind">{KINDS[job.kind]}</p>}
        {done && (
          <div className="result">
            <b>{formatBytes(job.blob!.size)}</b>
            {!job.kept && <em>{saved < 1 ? "under 1%" : `${Math.min(saved, 99)}%`} smaller</em>}
          </div>
        )}
        {job.status === "working" && (
          <div role="status">
            <p>
              {job.loading ? "Loading engine… (first use only)"
                : job.sampling && !job.total ? "Checking a few pages to pick the setting…"
                : !job.total ? "Opening…"
                : `${settings.exact ? `Try ${job.pass}: ` : job.pass! > 1 ? "Second try: " : ""}${job.page! < job.total ? `Page ${job.page} of ${job.total}` : "Finishing…"}`}
            </p>
            <progress aria-label="Compression progress" max={1} value={job.progress || undefined} />
            <small>{job.secondsLeft !== undefined ? formatTimeLeft(job.secondsLeft) : job.total ? "Estimating time left…" : "\u00a0"}</small>
          </div>
        )}
        {job.note && <p className={`note ${job.status === "done" ? "" : "bad"}`}>{job.note}</p>}
        {done && !running && !job.asPictures && (job.kept || job.blob!.size > target) && (
          <div className="pictures">
            <button className="btn" disabled={!usable} onClick={() => { setOpen(false); onPictures(); }}>Compress as pictures</button>
            <small>Shrinks more, but text can no longer be selected or searched.</small>
          </div>
        )}
        {job.status === "error" && job.detail && (
          <details className="detail">
            <summary>Technical details</summary>
            <p>{job.detail}</p>
          </details>
        )}

        {job.status === "password" && (
          <form className="unlock" onSubmit={(e) => { e.preventDefault(); onUnlock(password); }}>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="PDF password" required />
            <button className="btn primary" type="submit">Unlock</button>
          </form>
        )}

        {running ? (
          <button className="btn stop" onClick={onCancel}>Cancel</button>
        ) : (
          <>
            {done && (
              <>
                <label className="rename">
                  <span>File name</span>
                  <input type="text" value={job.name ?? defaultName(job.file.name, job.kept)} spellCheck={false} maxLength={150}
                    onChange={(e) => onRename(e.target.value)} />
                  <span>.pdf</span>
                </label>
                <a className="btn primary" href={job.url} download={downloadName(job)}>Download</a>
                <Share key={job.url} blob={job.blob!} name={downloadName(job)} />
              </>
            )}
            <button className={`btn ${done ? "" : "primary"}`} disabled={!usable} onClick={() => { setOpen(false); onStart(false); }}>
              {done ? "Compress again" : job.status === "error" ? "Try again" : "Compress"}
            </button>
            {others > 0 && <button className="btn" disabled={target <= 0} onClick={() => { setOpen(false); onStart(true); }}>Compress all</button>}
          </>
        )}
      </div>
    </div>
  );
}
