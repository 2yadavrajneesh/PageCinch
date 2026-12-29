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
  const quality = settings.quality ?? "balanced";
  const unused = job.kind === "image" ? QUALITIES.find((q) => q.value === quality && q.value !== "balanced") : undefined;
  const extras = [settings.gray && "black and white", settings.exact && "exact goal"].filter(Boolean).join(", ");

  return (
    <div className={`panel ${open ? "open" : ""} ${done ? "done" : ""}`} inert={inert}>
      <div className="controls">
        <div className="quick">
          {!open && (settings.goal === "percent" ? (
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
        <fieldset className="basic" disabled={running}>
          {settings.goal === "percent" ? (
            <>
              <label className="big" htmlFor="percent">{settings.percent}% <span>smaller</span></label>
              <input id="percent" type="range" min="10" max="90" step="5" value={settings.percent}
                onChange={(e) => onSettings({ percent: Number(e.target.value) })} />
              <div className="chips" role="group" aria-label="Percent presets">
                {[25, 50, 75].map((p) => (
                  <button type="button" key={p} aria-pressed={settings.percent === p} onClick={() => onSettings({ percent: p })}>{p}%</button>
                ))}
              </div>
            </>
          ) : (
            <p className="big">{settings.targetMB || "?"} MB <span>or less</span></p>
          )}
          <p className="goal">
            {unused ? `${unused.label} quality does not use this goal.`
              : target >= job.file.size ? `Already under ${formatBytes(target)}`
              : `${formatBytes(job.file.size)} → ${formatBytes(target)} or less`}
          </p>
          {settings.goal === "size" && (
            <button type="button" className="link" onClick={() => onSettings({ goal: "percent" })}>Use percent instead</button>
          )}
          {!open && extras && <p className="goal">Also on: {extras}</p>}
        </fieldset>

        <div className="toggle">
          <button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Fewer options ▴" : "More options ▾"}</button>
          {open && (
            <button className="btn reset" disabled={running} onClick={() => onSettings(DEFAULTS)} aria-label="Reset to default" title="Reset to default">
              <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                <path d="M3 3v5h5" />
              </svg>
            </button>
          )}
        </div>

        <fieldset className="extra" disabled={running}>
          <div className="presets" role="group" aria-label="Size presets">
            {PRESETS.map(({ name, size, mb }) => (
              <button key={mb} className="btn" aria-pressed={settings.goal === "size" && settings.targetMB === mb}
                onClick={() => onSettings({ goal: "size", targetMB: mb })}>
                <small>{name}</small> {size}
              </button>
            ))}
          </div>
          <label className="custom">
            Other limit
            <input type="number" min="0.1" step="any" value={settings.goal === "size" ? settings.targetMB : ""} placeholder="e.g. 10"
              onChange={(e) => onSettings({ goal: "size", targetMB: e.target.value })} />
            MB
          </label>
          {job.kind === "image" && (
            <div className="switch quality" role="group" aria-label="Picture quality">
              {QUALITIES.map(({ value, label, hint }) => (
                <button type="button" key={value} title={hint} aria-pressed={quality === value} onClick={() => onSettings({ quality: value })}>{label}</button>
              ))}
            </div>
          )}
          <label className="check">
            <input type="checkbox" checked={settings.gray} onChange={(e) => onSettings({ gray: e.target.checked })} />
            Black and white
          </label>
          <label className="check">
            <input type="checkbox" checked={settings.exact} onChange={(e) => onSettings({ exact: e.target.checked })} />
            <span title="Slower: several tries">Exact goal</span>
          </label>
          {job.kind && <p className="kind">{KINDS[job.kind]}</p>}
        </fieldset>
      </div>

      <div className="outcome">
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
