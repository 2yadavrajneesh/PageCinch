"use client";

import JSZip from "jszip";
import { useEffect, useRef, useState } from "react";
import { formatBytes, outputName } from "@/lib/format";
import type { Settings } from "@/lib/types";
import { Logo } from "./Logo";
import { Stage } from "./Stage";
import { ThemeToggle } from "./ThemeToggle";
import { useQueue } from "./useQueue";

export function App() {
  const [settings, setSettings] = useState<Settings>({ level: "balanced", useTarget: false, targetMB: "20", gray: false });
  const [selected, setSelected] = useState<string | null>(null);
  const { jobs, running, add, remove, cancel, start, unlock, clear } = useQueue(settings, selected);
  const [over, setOver] = useState(false);
  const [message, setMessage] = useState("");
  const [zipping, setZipping] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const current = jobs.find((j) => j.id === selected) ?? jobs[0];
  const done = jobs.filter((j) => j.status === "done" && j.blob);
  const set = (change: Partial<Settings>) => setSettings((s) => ({ ...s, ...change }));
  const pick = () => input.current?.click();

  const take = (files: FileList) => {
    const added = add(files);
    setMessage(added.length < files.length ? "Only PDF files can be added." : "");
    if (added[0]) setSelected(added[0].id);
  };
  const takeRef = useRef(take);
  takeRef.current = take;

  // Accept drops anywhere, so a near miss does not open the file in the tab.
  useEffect(() => {
    const onOver = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      setOver(true);
    };
    const onLeave = (e: DragEvent) => { if (!e.relatedTarget) setOver(false); };
    const onDrop = (e: DragEvent) => {
      e.preventDefault();
      setOver(false);
      if (e.dataTransfer?.files.length) takeRef.current(e.dataTransfer.files);
    };
    window.addEventListener("dragover", onOver);
    window.addEventListener("dragleave", onLeave);
    window.addEventListener("drop", onDrop);
    return () => {
      window.removeEventListener("dragover", onOver);
      window.removeEventListener("dragleave", onLeave);
      window.removeEventListener("drop", onDrop);
    };
  }, []);

  async function downloadZip() {
    setZipping(true);
    try {
      const zip = new JSZip();
      const used = new Map<string, number>();
      for (const j of done) {
        const base = outputName(j.file.name);
        const n = used.get(base) ?? 0;
        used.set(base, n + 1);
        zip.file(n ? base.replace(/\.pdf$/, `-${n + 1}.pdf`) : base, j.blob!);
      }
      const url = URL.createObjectURL(await zip.generateAsync({ type: "blob" })); // PDFs are stored as is
      const a = document.createElement("a");
      a.href = url;
      a.download = "pagecinch.zip";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch {
      setMessage("The ZIP was too large for this device. Download the files one by one.");
    } finally {
      setZipping(false);
    }
  }

  return (
    <div className={`shell ${jobs.length ? "" : "empty"} ${over ? "over" : ""}`}>
      <header>
        <Logo />
        <span className="brand">PageCinch</span>
        <span className="private">Files stay on your device</span>
        <a href="https://github.com/2yadavrajneesh/PageCinch" title="Powered by Ghostscript, free software under the AGPL">Source (AGPL)</a>
        <ThemeToggle />
      </header>
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden
        onChange={(e) => { if (e.target.files) take(e.target.files); e.target.value = ""; }} />

      {!current ? (
        <main className="welcome">
          <button className="drop" onClick={pick}>
            <Logo size={64} />
            <strong>Drop PDFs here</strong>
            <span>or click to choose. 200 MB and larger is fine on a computer with enough memory.</span>
          </button>
          {message && <p className="note bad" role="alert">{message}</p>}
        </main>
      ) : (
        <>
          <aside aria-label="Files">
            <button className="btn add" onClick={pick}>+ Add PDFs</button>
            <ul>
              {jobs.map((j) => (
                <li key={j.id} className={j.id === current.id ? "on" : ""}>
                  <button className="file" onClick={() => setSelected(j.id)}>
                    <b>{j.file.name}</b>
                    <small>
                      {j.status === "done" && j.blob ? `${formatBytes(j.file.size)} → ${formatBytes(j.blob.size)}` : formatBytes(j.file.size)}
                      {j.status === "working" && " · working"}
                      {j.status === "password" && " · locked"}
                      {j.status === "error" && " · failed"}
                    </small>
                  </button>
                  <button className="icon" onClick={() => remove(j.id)} aria-label={`Remove ${j.file.name}`}>✕</button>
                </li>
              ))}
            </ul>
          </aside>

          <main>
            {message && <p className="note bad" role="alert">{message}</p>}
            <Stage key={current.id} job={current} settings={settings} running={running}
              onLevel={(level) => set({ level })} onUnlock={(p) => unlock(current.id, p)} />
          </main>

          <footer>
            <label>
              <input type="checkbox" checked={settings.useTarget} disabled={running} onChange={(e) => set({ useTarget: e.target.checked })} />
              Fit under
            </label>
            <span>
              <input type="number" min="0.1" step="any" value={settings.targetMB} disabled={!settings.useTarget || running}
                onChange={(e) => set({ targetMB: e.target.value })} aria-label="Target size in MB" /> MB
            </span>
            <label>
              <input type="checkbox" checked={settings.gray} disabled={running} onChange={(e) => set({ gray: e.target.checked })} />
              Black and white
            </label>
            <span className="gap" />
            <button className="btn" onClick={clear}>Clear all</button>
            {done.length > 1 && <button className="btn" onClick={downloadZip} disabled={zipping}>{zipping ? "Zipping…" : "Download ZIP"}</button>}
            {running ? (
              <button className="btn go stop" onClick={cancel}>Cancel</button>
            ) : (
              <button className="btn primary go" onClick={start} disabled={!jobs.some((j) => j.status === "waiting" || j.status === "done")}>
                {jobs.some((j) => j.status === "waiting") ? (jobs.length > 1 ? "Compress all" : "Compress") : "Compress again"}
              </button>
            )}
          </footer>
        </>
      )}
    </div>
  );
}
