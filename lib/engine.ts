/** Runs one compression in its own worker and frees the worker afterwards. */

export type Result =
  | { type: "done"; blob?: Blob; pages?: number; damaged?: boolean }
  | { type: "password" }
  | { type: "error"; memory: boolean; detail: string };

export function runTask(
  message: Record<string, unknown>,
  signal: AbortSignal,
  onProgress?: (page: number, total: number) => void, // 0, 0 once the engine has loaded
): Promise<Result> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason);
    const w = new Worker("/engine/worker.js", { type: "module" });
    const end = () => {
      w.terminate();
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      end();
      reject(signal.reason);
    };
    signal.addEventListener("abort", abort);
    w.onmessage = ({ data }) => {
      if (data.type === "loaded") return onProgress?.(0, 0);
      if (data.type === "progress") return onProgress?.(data.page, data.total);
      end();
      resolve(data as Result);
    };
    w.onerror = (e) => {
      end();
      resolve({ type: "error", memory: /memory/i.test(e.message), detail: e.message || "The engine did not load." });
    };
    w.postMessage(message);
  });
}
