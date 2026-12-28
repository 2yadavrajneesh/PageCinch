"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { compress } from "@/lib/compress";
import { detectKind } from "@/lib/detect";
import { explain } from "@/lib/errors";
import { formatBytes } from "@/lib/format";
import { isBlackAndWhiteScan, toPictures } from "@/lib/pictures";
import { progressTracker } from "@/lib/progress";
import { forget, restore, save } from "@/lib/store";
import { targetBytes, type Job, type Quality, type Settings } from "@/lib/types";

let engineLoaded = false; // after the first run the engine comes from the browser cache

/** Files are compressed one at a time, so large ones never compete for memory. */
export function useQueue(settings: Settings, onStorageFull: () => void) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [running, setRunning] = useState<string[]>([]); // ids still to compress
  const [ready, setReady] = useState(false);
  const current = useRef<{ id: string; abort: AbortController } | null>(null);
  const full = useRef(onStorageFull);
  full.current = onStorageFull;

  const keep = (job: Job) => save(job).catch(() => full.current());

  useEffect(() => {
    restore()
      .then((saved) => setJobs((list) => [...saved, ...list]))
      .catch(() => {})
      .finally(() => setReady(true));
    return () => current.current?.abort.abort();
  }, []);

  const patch = useCallback((id: string, change: Partial<Job>) => {
    setJobs((list) => list.map((j) => (j.id === id ? { ...j, ...change } : j)));
  }, []);

  const stop = () => {
    current.current?.abort.abort();
    current.current = null;
  };

  useEffect(() => {
    if (!running.length || current.current) return;
    const id = running[0];
    const next = () => setRunning((ids) => ids.filter((x) => x !== id));
    const job = jobs.find((j) => j.id === id);
    if (!job) return next();

    const abort = new AbortController();
    current.current = { id, abort };
    const finish = (change: Partial<Job>) => {
      current.current = null;
      patch(id, change);
      next();
    };
    const target = targetBytes(settings, job.file.size);
    patch(id, { status: "working", pass: 1, page: 0, total: 0, progress: 0, secondsLeft: undefined, loading: !engineLoaded, sampling: false, note: "", detail: undefined });
    let track = progressTracker();
    let tried = 1;
    let quality: Quality = "balanced"; // the choice applies to image PDFs only
    const squeeze = () =>
      compress(job.file, target, { exact: settings.exact, gray: settings.gray, password: job.password }, abort.signal, (pass, page, total, left) => {
        engineLoaded = true;
        // Without exact matching a second try is a fresh run, so the bar starts again.
        if (pass !== tried && !settings.exact) track = progressTracker();
        tried = pass;
        patch(id, { pass, page, total, loading: false, sampling: false, ...track(pass, page, total, left) });
      }, () => {
        engineLoaded = true;
        patch(id, { loading: false, sampling: true });
      });
    const redraw = () =>
      toPictures(job.file, target, { gray: settings.gray, password: job.password, quality }, abort.signal, (page, total) =>
        patch(id, { page, total, loading: false, ...track(1, page, total, 1) }),
      ).then((r) => ({ type: "done" as const, damaged: false, ...r }));
    let pictured = !!job.asPictures;
    let textOnly = job.kind === "text";
    /** Scans and photos have no text to lose, so they may be redrawn when the engine falls short. */
    const auto = async () => {
      const kind = await detectKind(job.file, job.password);
      abort.signal.throwIfAborted();
      if (kind) patch(id, { kind });
      textOnly = kind === "text";
      if (kind === "image") quality = settings.quality ?? "balanced";
      // Asking for the sharpest or smallest result means choosing the picture setting directly.
      if (quality !== "balanced") {
        patch(id, { loading: false, sampling: true });
        pictured = true;
        return redraw();
      }
      // The engine turns black-and-white scans into blurry greys, so these are redrawn from the start.
      if (kind === "image" && (await isBlackAndWhiteScan(job.file, job.password, abort.signal).catch(() => false))) {
        patch(id, { loading: false, sampling: true });
        const crisp = await redraw().catch(() => undefined);
        abort.signal.throwIfAborted();
        if (crisp && crisp.blob.size < job.file.size) {
          pictured = true;
          return crisp;
        }
        track = progressTracker();
        patch(id, { page: 0, total: 0, progress: 0, secondsLeft: undefined });
      }
      const first = await squeeze();
      if (kind !== "image" || first.type !== "done") return first;
      if (first.blob.size < job.file.size && first.blob.size <= target) return first;
      track = progressTracker();
      patch(id, { page: 0, total: 0, progress: 0, secondsLeft: undefined, sampling: true });
      // If drawing fails (a phone short of memory, say), the engine's result still stands.
      const second = await redraw().catch(() => undefined);
      abort.signal.throwIfAborted();
      if (!second || second.blob.size >= Math.min(first.blob.size, job.file.size)) return first;
      pictured = true;
      return second;
    };
    if (job.asPictures) {
      patch(id, { loading: false, sampling: true });
      if (job.kind === "image") quality = settings.quality ?? "balanced";
    }
    (job.asPictures ? redraw() : auto())
      .then((result) => {
        if (result.type === "password")
          return finish({ status: "password", note: job.password ? "That password did not work." : "This PDF is locked." });
        if (result.type === "error") return finish({ status: "error", note: explain(result), detail: result.detail });
        const kept = result.blob.size >= job.file.size;
        const blob: Blob = kept ? job.file : result.blob;
        const notes = [
          kept &&
            (pictured
              ? "Saving the pages as pictures would make this file bigger, so your original is kept."
              : `Normal compression only made this file bigger (${formatBytes(result.blob.size)}), so your original is kept.`),
          !kept && quality === "balanced" && blob.size > target &&
            (pictured ? "This missed the goal. It is the smallest picture setting."
              : textOnly ? "This PDF is mostly text, so there is little to shrink."
              : settings.exact ? "Your goal is out of reach. This is the smallest result." : "This missed the goal. Turn on exact matching to get closer."),
          !kept && result.damaged && "Problems in the original were repaired. Check the pages.",
          !kept && job.password && "The new file has no password.",
          !kept && pictured && "Pages are now pictures, so text cannot be selected or searched and links do not work.",
        ].filter(Boolean);
        const change: Partial<Job> = { status: "done", asPictures: pictured, blob, kept, pages: result.pages, note: notes.join(" ") };
        // A result made from a locked file is not written to disk without its password.
        if (!job.password) keep({ ...job, ...change });
        finish({ ...change, url: URL.createObjectURL(blob) });
      })
      .catch((error) => {
        // Cancelled: whoever cancelled has already updated the list.
        if (abort.signal.aborted) return;
        const detail = String(error?.message ?? error);
        finish({ status: "error", note: explain({ memory: /memory|allocation/i.test(detail), detail }), detail });
      });
  }, [running, jobs, settings, patch]);

  const release = (job: Job) => job.url && URL.revokeObjectURL(job.url);
  const fresh: Partial<Job> = { status: "waiting", blob: undefined, url: undefined, kept: false, note: "", detail: undefined, asPictures: false };

  const rename = (id: string, name: string) => {
    patch(id, { name });
    const job = jobs.find((j) => j.id === id);
    if (job && !job.password) keep({ ...job, name });
  };

  const add = (files: Iterable<File>) => {
    const added: Job[] = Array.from(files)
      .filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name))
      .map((file, i) => ({ id: crypto.randomUUID(), file, addedAt: Date.now() + i, status: "waiting" }));
    setJobs((list) => [...list, ...added]);
    added.forEach(keep);
    return added;
  };

  const remove = (id: string) => {
    if (current.current?.id === id) stop();
    jobs.filter((j) => j.id === id).forEach(release);
    setRunning((ids) => ids.filter((x) => x !== id));
    setJobs((list) => list.filter((j) => j.id !== id));
    forget(id).catch(() => {});
  };

  const start = (ids: string[], asPictures = false) => {
    jobs.filter((j) => ids.includes(j.id)).forEach((j) => {
      release(j);
      patch(j.id, { ...fresh, asPictures });
    });
    setRunning(ids);
  };

  const cancel = () => {
    const id = current.current?.id;
    stop();
    setRunning([]);
    if (id) patch(id, fresh);
  };

  const clear = () => {
    stop();
    setRunning([]);
    jobs.forEach((j) => {
      release(j);
      forget(j.id).catch(() => {});
    });
    setJobs([]);
  };

  const unlock = (id: string, password: string) => patch(id, { status: "waiting", password, note: "" });

  return { jobs, ready, running: running.length > 0, add, remove, start, cancel, clear, unlock, rename, patch };
}
