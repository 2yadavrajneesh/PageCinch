"use client";

import JSZip from "jszip";
import { useEffect, useRef, useState } from "react";
import { outputName } from "@/lib/format";
import type { Level, Settings } from "@/lib/types";
import { JobRow } from "./JobRow";
import { useQueue } from "./useQueue";

const LEVELS: { id: Level; name: string; hint: string }[] = [
  { id: "light", name: "Light", hint: "Sharp enough to print" },
  { id: "balanced", name: "Balanced", hint: "Good for reading and email" },
  { id: "strong", name: "Strong", hint: "Smaller, softer images" },
  { id: "extreme", name: "Tightest", hint: "Smallest, visibly blurry" },
];

export function App() {
  const [settings, setSettings] = useState<Settings>({ level: "balanced", useTarget: false, targetMB: "20", gray: false });
  const { jobs, running, add, remove, cancel, start, unlock, clear } = useQueue(settings);
  const [over, setOver] = useState(false);
  const [message, setMessage] = useState("");
  const [zipping, setZipping] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const take = (files: FileList) => setMessage(add(files) < files.length ? "Only PDF files can be added." : "");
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

  const done = jobs.filter((j) => j.status === "done" && j.blob);
  const set = (change: Partial<Settings>) => setSettings((s) => ({ ...s, ...change }));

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
    <>
      <header>
        <div className="wrap">
          <p className="brand">PageCinch</p>
          <h1>Pull heavy PDFs <span>tight.</span></h1>
          <p className="lede">200 MB and beyond, compressed on your own device. Nothing is uploaded.</p>
        </div>
      </header>

      <main className="wrap">
        <button className={`drop ${over ? "over" : ""} ${jobs.length ? "small" : ""}`} onClick={() => input.current?.click()}>
          <strong>{jobs.length ? "Add more PDFs" : "Drop your PDFs here"}</strong>
          <span>or click to choose</span>
        </button>
        <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden
          onChange={(e) => { if (e.target.files) take(e.target.files); e.target.value = ""; }} />
        {message && <p className="note" role="alert">{message}</p>}

        <fieldset disabled={running}>
          <legend>How tight?</legend>
          <div className={`levels ${settings.useTarget ? "off" : ""}`}>
            {LEVELS.map((l, i) => (
              <label key={l.id} style={{ ["--squeeze" as string]: 100 - i * 9 + "%" }}>
                <input type="radio" name="level" checked={settings.level === l.id} disabled={settings.useTarget}
                  onChange={() => set({ level: l.id })} />
                <b>{l.name}</b>
                <small>{l.hint}</small>
              </label>
            ))}
          </div>
          <div className="options">
            <label>
              <input type="checkbox" checked={settings.useTarget} onChange={(e) => set({ useTarget: e.target.checked })} />
              Fit under
              <input type="number" min="0.1" step="any" value={settings.targetMB} disabled={!settings.useTarget}
                onChange={(e) => set({ targetMB: e.target.value })} aria-label="Target size in MB" />
              MB
            </label>
            <label>
              <input type="checkbox" checked={settings.gray} onChange={(e) => set({ gray: e.target.checked })} />
              Black and white
            </label>
          </div>
        </fieldset>

        {jobs.length > 0 && (
          <>
            <ul className="jobs">
              {jobs.map((j) => (
                <JobRow key={j.id} job={j} onRemove={() => remove(j.id)} onUnlock={(p) => unlock(j.id, p)} />
              ))}
            </ul>
            <div className="bar">
              {running ? (
                <button className="main stop" onClick={cancel}>Cancel</button>
              ) : (
                <button className="main" onClick={start}>
                  {jobs.some((j) => j.status === "waiting") ? "Cinch it" : "Cinch again"}
                </button>
              )}
              {done.length > 1 && <button onClick={downloadZip} disabled={zipping}>{zipping ? "Zipping…" : "Download ZIP"}</button>}
              <button onClick={clear}>Clear all</button>
            </div>
          </>
        )}
      </main>

      <footer className="wrap">
        <p>Very large files need a computer with plenty of memory. Compressing a digitally signed PDF voids its signature.</p>
        <p>
          Powered by Ghostscript. Free software under the AGPL.{" "}
          <a href="https://github.com/2yadavrajneesh/PageCinch">Source code</a>
        </p>
      </footer>
    </>
  );
}
