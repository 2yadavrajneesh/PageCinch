"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Job, Settings } from "@/lib/types";

/** Files are compressed one at a time, so large ones never compete for memory. */
export function useQueue(settings: Settings) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [running, setRunning] = useState(false);
  const worker = useRef<{ id: string; w: Worker } | null>(null);

  const patch = useCallback((id: string, change: Partial<Job>) => {
    setJobs((list) => list.map((j) => (j.id === id ? { ...j, ...change } : j)));
  }, []);

  const stopWorker = useCallback(() => {
    worker.current?.w.terminate();
    worker.current = null;
  }, []);

  useEffect(() => stopWorker, [stopWorker]);

  useEffect(() => {
    if (!running || worker.current) return;
    const job = jobs.find((j) => j.status === "waiting");
    if (!job) {
      setRunning(false);
      return;
    }
    const w = new Worker("/engine/worker.js", { type: "module" });
    worker.current = { id: job.id, w };
    const finish = (change: Partial<Job>) => {
      stopWorker();
      patch(job.id, change);
    };
    w.onmessage = ({ data }) => {
      if (data.type === "progress") patch(job.id, { page: data.page, total: data.total, level: data.level });
      else if (data.type === "password")
        finish({ status: "password", note: job.password ? "That password did not work." : "This PDF is locked." });
      else if (data.type === "error") finish({ status: "error", note: data.message });
      else {
        const kept = data.blob.size >= job.file.size;
        const blob: Blob = kept ? job.file : data.blob;
        const target = settings.useTarget ? Number(settings.targetMB) * 1024 * 1024 : 0;
        const notes = [
          kept && "Already well compressed, so your original is kept.",
          target && blob.size > target && "Could not reach the target size; this is the smallest result.",
          !kept && data.damaged && "Problems in the original were repaired. Check the pages before using it.",
          !kept && job.password && "The new file has no password.",
        ].filter(Boolean);
        finish({ status: "done", blob, url: URL.createObjectURL(blob), kept, level: data.level, note: notes.join(" ") });
      }
    };
    w.onerror = () => finish({ status: "error", note: "The compression engine did not load. Check your connection and retry." });
    patch(job.id, { status: "working", page: 0, total: 0, note: "" });
    const target = Number(settings.targetMB);
    w.postMessage({
      file: job.file,
      password: job.password,
      level: settings.level,
      gray: settings.gray,
      targetBytes: settings.useTarget && target > 0 ? target * 1024 * 1024 : 0,
    });
  }, [running, jobs, settings, patch, stopWorker]);

  const add = (files: Iterable<File>) => {
    const next: Job[] = Array.from(files)
      .filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name))
      .map((file) => ({ id: crypto.randomUUID(), file, status: "waiting" }));
    setJobs((list) => [...list, ...next]);
    return next.length;
  };

  const release = (job: Job) => job.url && URL.revokeObjectURL(job.url);

  const remove = (id: string) => {
    if (worker.current?.id === id) stopWorker();
    const job = jobs.find((j) => j.id === id);
    if (job) release(job);
    setJobs((list) => list.filter((j) => j.id !== id));
  };

  const cancel = () => {
    const id = worker.current?.id;
    stopWorker();
    setRunning(false);
    if (id) patch(id, { status: "waiting" });
  };

  const start = () => {
    // Running again re-does finished files with the current settings.
    if (!jobs.some((j) => j.status === "waiting")) {
      jobs.forEach(release);
      setJobs((list) => list.map((j) => ({ ...j, status: "waiting", blob: undefined, url: undefined, note: "" })));
    }
    setRunning(true);
  };

  const unlock = (id: string, password: string) => {
    patch(id, { status: "waiting", password, note: "" });
    setRunning(true);
  };

  const clear = () => {
    stopWorker();
    setRunning(false);
    jobs.forEach(release);
    setJobs([]);
  };

  return { jobs, running, add, remove, cancel, start, unlock, clear };
}
