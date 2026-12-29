"use client";

import JSZip from "jszip";
import { useEffect, useRef, useState } from "react";
import { downloadName, formatBytes } from "@/lib/format";
import { detectKind } from "@/lib/detect";
import { About } from "./About";
import { Install } from "./Install";
import { Confirm, type Question } from "./Confirm";
import { DEFAULTS, MAX_FILES, type Settings } from "@/lib/types";
import { Logo } from "./Logo";
import { Panel } from "./Panel";
import { ShrinkWrapLink } from "./ShrinkWrapLink";
import { Preview } from "./Preview";
import { ThemeToggle } from "./ThemeToggle";
import { useQueue } from "./useQueue";

export function App() {
  const [settings, setSettings] = useState<Settings>(DEFAULTS);
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const { jobs, ready, running, add, remove, start, cancel, clear, unlock, rename, patch } = useQueue(settings, () =>
    setMessage("Browser storage is full, so this file will not survive a refresh."),
  );
  const [over, setOver] = useState(false);
  const [zipping, setZipping] = useState(false);
  const [question, setQuestion] = useState<Question | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const [drawer, setDrawer] = useState(false); // the file list, on phones
  const chip = useRef<HTMLButtonElement>(null);
  const closer = useRef<HTMLButtonElement>(null);

  const current = jobs.find((j) => j.id === selected) ?? jobs[0];

  // Say what kind of PDF this is as soon as it is picked.
  const { id: currentId, file: currentFile, password: currentPassword, kind: currentKind } = current ?? {};
  useEffect(() => {
    if (!currentId || !currentFile || currentKind) return;
    detectKind(currentFile, currentPassword).then((kind) => kind && patch(currentId, { kind }));
  }, [currentId, currentFile, currentPassword, currentKind, patch]);
  const done = jobs.filter((j) => j.status === "done" && j.blob);
  const set = (change: Partial<Settings>) => setSettings((s) => ({ ...s, ...change }));

  // Remember the chosen goal across refreshes.
  const loaded = useRef(false);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("pagecinch.settings");
      if (saved) setSettings((s) => ({ ...s, ...JSON.parse(saved) }));
    } catch {
      /* storage may be unavailable */
    }
  }, []);
  useEffect(() => {
    if (!loaded.current) {
      loaded.current = true;
      return;
    }
    try {
      localStorage.setItem("pagecinch.settings", JSON.stringify(settings));
    } catch {
      /* storage may be unavailable */
    }
  }, [settings]);
  const pick = () => input.current?.click();

  const shut = () => {
    setDrawer(false);
    chip.current?.focus();
  };
  useEffect(() => {
    if (!drawer) return;
    closer.current?.focus();
    const key = (e: KeyboardEvent) => {
      // An open confirm box takes Escape first.
      if (e.key === "Escape" && !document.querySelector("dialog[open]")) shut();
    };
    // Wider windows show the list in place, so there is nothing left to close.
    const narrow = window.matchMedia("(max-width: 820px), (max-width: 960px) and (max-height: 500px)");
    const widened = () => { if (!narrow.matches) setDrawer(false); };
    window.addEventListener("keydown", key);
    narrow.addEventListener("change", widened);
    return () => {
      window.removeEventListener("keydown", key);
      narrow.removeEventListener("change", widened);
    };
  }, [drawer]);
  useEffect(() => { if (!jobs.length) setDrawer(false); }, [jobs.length]);

  const askRemove = (id: string, name: string) =>
    setQuestion({
      title: "Remove this file?",
      text: `“${name}” and its compressed copy will be removed from this app. The file on your computer is not touched.`,
      action: "Remove",
      run: () => { setMessage(""); remove(id); },
    });
  const askClear = () =>
    setQuestion({
      title: "Clear all files?",
      text: `${jobs.length === 1 ? "1 file" : `All ${jobs.length} files`} and any compressed copies will be removed from this app. Files on your computer are not touched.`,
      action: "Clear all",
      run: () => { setMessage(""); clear(); },
    });

  const take = (files: FileList) => {
    const all = Array.from(files);
    const pdfs = all.filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name));
    const added = add(pdfs.slice(0, Math.max(MAX_FILES - jobs.length, 0)));
    setMessage(
      added.length < pdfs.length ? `Up to ${MAX_FILES} files at a time. ${pdfs.length - added.length} not added.`
        : pdfs.length < all.length ? "Only PDF files can be added." : "",
    );
    if (added[0]) {
      setSelected(added[0].id);
      setDrawer(false);
    }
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
        const base = downloadName(j);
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
    <div className={`shell ${jobs.length ? "" : "empty"} ${over ? "over" : ""} ${drawer ? "drawer" : ""}`}>
      <header inert={drawer}>
        <Logo />
        <span className="brand">PageCinch</span>
        <span className="gap" />
        {current && (
          <button ref={chip} className="filechip" onClick={() => setDrawer(true)} aria-haspopup="dialog" aria-expanded={drawer}
            aria-label={`Files: ${current.file.name}. Open the list to switch or add files`}>
            <span>
              <b>{current.file.name}</b>
              <small>
                {current.status === "done" && current.blob ? `${formatBytes(current.file.size)} → ${formatBytes(current.blob.size)}` : formatBytes(current.file.size)}
                {jobs.length > 1 && ` · ${jobs.length} files`}
              </small>
            </span>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M15 6l-6 6 6 6" />
            </svg>
          </button>
        )}
        <ShrinkWrapLink />
        <Install />
        <About />
        <ThemeToggle />
      </header>
      <input ref={input} type="file" accept="application/pdf,.pdf" multiple hidden
        onChange={(e) => { if (e.target.files) take(e.target.files); e.target.value = ""; }} />

      {!current ? (
        <main className="welcome">
          {ready && (
            <button className="drop" onClick={pick}>
              <Logo size={64} />
              <strong><span className="wide">Drop your PDFs here</span><span className="narrow">Add your PDFs</span></strong>
              <span><span className="wide">Or click to choose.</span><span className="narrow">Tap to choose files.</span> Up to {MAX_FILES} at a time. They stay on your device and are never uploaded.</span>
            </button>
          )}
          {message && <p className="note bad" role="alert">{message}</p>}
        </main>
      ) : (
        <>
          {drawer && <div className="scrim" onClick={shut} />}
          <aside aria-label="Files">
            <div className="drawer-head">
              <h2>Your files</h2>
              <button ref={closer} className="icon" onClick={shut} aria-label="Close file list">✕</button>
            </div>
            <button className="btn add" onClick={pick} disabled={jobs.length >= MAX_FILES}>
              {jobs.length >= MAX_FILES ? `${MAX_FILES} of ${MAX_FILES} files` : "+ Add PDFs"}
            </button>
            <ul>
              {jobs.map((j) => (
                <li key={j.id} className={j.id === current.id ? "on" : ""}>
                  <button className="file" onClick={() => { setSelected(j.id); if (drawer) shut(); }}>
                    <b title={j.file.name}>{j.file.name}</b>
                    <small>
                      {j.status === "done" && j.blob ? `${formatBytes(j.file.size)} → ${formatBytes(j.blob.size)}` : formatBytes(j.file.size)}
                      {j.status === "working" && " · working"}
                      {j.status === "password" && " · locked"}
                      {j.status === "error" && " · failed"}
                    </small>
                  </button>
                  <button className="icon" onClick={() => askRemove(j.id, j.file.name)} aria-label={`Remove ${j.file.name}`}>✕</button>
                </li>
              ))}
            </ul>
            <div className="side">
              {done.length > 1 && <button className="btn" onClick={downloadZip} disabled={zipping}>{zipping ? "Zipping…" : "Download ZIP"}</button>}
              <button className="btn" onClick={askClear}>Clear all</button>
              <small>Up to {MAX_FILES} files. Kept for 24 hours.</small>
            </div>
          </aside>

          <Panel key={current.id} inert={drawer} job={current} settings={settings} onSettings={set} running={running}
            others={jobs.filter((j) => j.id !== current.id && j.status === "waiting").length}
            onStart={(all) => start(all ? jobs.filter((j) => j.status === "waiting").map((j) => j.id) : [current.id])}
            onCancel={cancel} onUnlock={(p) => unlock(current.id, p)} onPictures={() => start([current.id], true)} onRename={(name) => rename(current.id, name)} />

          <main inert={drawer}>
            <div className="stage-head">
              <h1 title={current.file.name}>{current.file.name}</h1>
              <p>{formatBytes(current.file.size)}</p>
            </div>
            {message && <p className="note bad" role="alert">{message}</p>}
            <Preview key={current.id} job={current} onChange={(c) => patch(current.id, c)} />
          </main>
        </>
      )}

      <Confirm question={question} onClose={() => setQuestion(null)} />
    </div>
  );
}
