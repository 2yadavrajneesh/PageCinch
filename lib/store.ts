// Keeps files and results in this browser for 24 hours, so a refresh does not lose them.
import type { Job } from "./types";

type Saved = Pick<Job, "id" | "file" | "addedAt" | "pages" | "blob" | "kept" | "note" | "name">;

const DAY = 24 * 60 * 60 * 1000;

function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("pagecinch", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("jobs", { keyPath: "id" });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction("jobs", mode);
      const request = work(tx.objectStore("jobs"));
      tx.oncomplete = () => { open.result.close(); resolve(request.result); };
      tx.onerror = tx.onabort = () => { open.result.close(); reject(tx.error); };
    };
  });
}

/** Passwords are never saved. */
export const save = ({ id, file, addedAt, pages, blob, kept, note, name }: Job) =>
  run("readwrite", (s) => s.put({ id, file, addedAt, pages, blob, kept, note, name } satisfies Saved));

export const forget = (id: string) => run("readwrite", (s) => s.delete(id));

export async function restore(): Promise<Job[]> {
  const all = await run<Saved[]>("readonly", (s) => s.getAll());
  const expired = all.filter((j) => Date.now() - j.addedAt > DAY);
  await Promise.all(expired.map((j) => forget(j.id)));
  return all
    .filter((j) => !expired.includes(j))
    .sort((a, b) => a.addedAt - b.addedAt)
    .map((j) => ({ ...j, status: j.blob ? "done" : "waiting", url: j.blob && URL.createObjectURL(j.blob) }));
}
