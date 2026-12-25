"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Job, Settings } from "@/lib/types";

type Task = { id: string; mode: "compress" | "estimate"; w: Worker };

/** One engine runs at a time, so large files never compete for memory. Compressing beats estimating. */
export function useQueue(settings: Settings, selected: string | null) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [running, setRunning] = useState(false);
  const [tick, setTick] = useState(0); // bumps when the engine becomes free
  const task = useRef<Task | null>(null);

  const patch = useCallback((id: string, change: Partial<Job> | ((j: Job) => Partial<Job>)) => {
    setJobs((list) => list.map((j) => (j.id === id ? { ...j, ...(typeof change === "function" ? change(j) : change) } : j)));
  }, []);

  const stop = useCallback(() => {
    task.current?.w.terminate();
    task.current = null;
    setTick((n) => n + 1);
  }, []);

  useEffect(() => () => task.current?.w.terminate(), []);

  useEffect(() => {
    if (running && task.current?.mode === "estimate") {
      task.current.w.terminate();
      task.current = null;
    }
    if (task.current) return;

    const key = settings.gray ? "gray" : "color";
    let job: Job | undefined;
    if (running) {
      job = jobs.find((j) => j.status === "waiting");
      if (!job) return setRunning(false);
    } else {
      const needs = (j: Job) => (j.status === "waiting" || j.status === "done") && !j.estimates[key]?.complete;
      job = jobs.find((j) => j.id === selected && needs(j)) ?? jobs.find(needs);
      if (!job) return;
    }

    const { id, file, password } = job;
    const mode = running ? "compress" : "estimate";
    const w = new Worker("/engine/worker.js", { type: "module" });
    task.current = { id, mode, w };
    const finish = (change: Partial<Job> | ((j: Job) => Partial<Job>)) => {
      patch(id, change);
      stop();
    };
    const estimated = (change: object) => (j: Job) => ({
      estimates: { ...j.estimates, [key]: { ...j.estimates[key], ...change } },
    });

    w.onmessage = ({ data }) => {
      if (data.type === "progress") patch(id, { page: data.page, total: data.total, level: data.level });
      else if (data.type === "pages") patch(id, { pages: data.count });
      else if (data.type === "estimate") patch(id, estimated({ [data.level]: data.size }));
      else if (data.type === "estimated") finish(estimated({ complete: true }));
      else if (data.type === "password")
        finish({ status: "password", note: password ? "That password did not work." : "This PDF is locked." });
      else if (data.type === "error") {
        // A failed estimate should not stop the user from trying the real thing, unless the file is unreadable.
        if (mode === "estimate" && /memory/i.test(data.message)) finish(estimated({ complete: true }));
        else finish({ status: "error", note: data.message });
      } else {
        const kept = data.blob.size >= file.size;
        const blob: Blob = kept ? file : data.blob;
        const target = settings.useTarget ? Number(settings.targetMB) * 1024 * 1024 : 0;
        const notes = [
          kept && "Already well compressed, so your original is kept.",
          target && blob.size > target && "Could not reach the target size; this is the smallest result.",
          !kept && data.damaged && "Problems in the original were repaired. Check the pages before using it.",
          !kept && password && "The new file has no password.",
        ].filter(Boolean);
        finish({ status: "done", blob, url: URL.createObjectURL(blob), kept, level: data.level, pages: data.pages, note: notes.join(" ") });
      }
    };
    w.onerror = () => finish({ status: "error", note: "The compression engine did not load. Check your connection and retry." });

    if (mode === "compress") patch(id, { status: "working", page: 0, total: 0, note: "" });
    const target = Number(settings.targetMB);
    w.postMessage({
      mode,
      file,
      password,
      level: settings.level,
      gray: settings.gray,
      targetBytes: settings.useTarget && target > 0 ? target * 1024 * 1024 : 0,
    });
  }, [running, jobs, settings, selected, tick, patch, stop]);

  const release = (job: Job) => job.url && URL.revokeObjectURL(job.url);

  const add = (files: Iterable<File>) => {
    const next: Job[] = Array.from(files)
      .filter((f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name))
      .map((file) => ({ id: crypto.randomUUID(), file, status: "waiting", estimates: {} }));
    setJobs((list) => [...list, ...next]);
    return next;
  };

  const remove = (id: string) => {
    const job = jobs.find((j) => j.id === id);
    if (job) release(job);
    setJobs((list) => list.filter((j) => j.id !== id));
    if (task.current?.id === id) stop();
  };

  const cancel = () => {
    const id = task.current?.id;
    setRunning(false);
    if (id) patch(id, { status: "waiting" });
    stop();
  };

  const start = () => {
    // Running again re-does finished files with the current settings.
    if (!jobs.some((j) => j.status === "waiting")) {
      jobs.forEach(release);
      setJobs((list) =>
        list.map((j) => (j.status === "done" ? { ...j, status: "waiting", blob: undefined, url: undefined, note: "" } : j)),
      );
    }
    setRunning(true);
  };

  const unlock = (id: string, password: string) => patch(id, { status: "waiting", password, note: "", estimates: {} });

  const clear = () => {
    setRunning(false);
    jobs.forEach(release);
    setJobs([]);
    stop();
  };

  return { jobs, running, add, remove, cancel, start, unlock, clear };
}
