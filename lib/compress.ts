import { runTask, type Result } from "./engine";

type Step = { dpi: number; q: number };

// Gentlest to strongest. q is Ghostscript's JPEG QFactor: lower keeps more detail.
// The first step only tidies the file and leaves the pictures exactly as they are.
const STEPS: Step[] = [
  { dpi: 0, q: 0 },
  { dpi: 600, q: 0.08 },
  { dpi: 300, q: 0.15 },
  { dpi: 220, q: 0.25 },
  { dpi: 180, q: 0.4 },
  { dpi: 150, q: 0.6 },
  { dpi: 120, q: 0.76 },
  { dpi: 96, q: 0.9 },
  { dpi: 72, q: 1.2 },
  { dpi: 50, q: 2 },
];

// For one-try mode: the step that usually lands near each percentage. Real files vary.
const QUICK: [percent: number, step: number][] = [[30, 3], [60, 4], [80, 5], [87, 6], [92, 7], [100, 8]];

type Found = { blob: Blob; pages: number; damaged: boolean; step: Step };
type Failure = Extract<Result, { type: "error" }>;
export type Outcome = ({ type: "done" } & Omit<Found, "step">) | { type: "password" } | Failure;

/**
 * One try uses the usual step for the goal. Exact mode finds the gentlest step whose result
 * is small enough, by halving the range.
 * A step that runs out of memory is skipped: stronger steps need less.
 */
export async function compress(
  file: Blob,
  target: number,
  { exact, ...options }: { exact: boolean; gray: boolean; password?: string },
  signal: AbortSignal,
  // left: how many tries are expected from here, counting this one
  onProgress: (attempt: number, page: number, total: number, left: number) => void,
): Promise<Outcome> {
  let attempt = 0;
  let best: Found | undefined; // gentlest result that meets the target
  let smallest: Found | undefined;
  let failure: Failure | undefined;

  /** Returns whether the step met the target, or null if the whole job cannot continue. */
  const run = async (step: Step, left = 1) => {
    attempt++;
    const r = await runTask({ file, step, ...options }, signal, (page, total) => onProgress(attempt, page, total, left));
    if (r.type === "password") return null;
    if (r.type === "error") {
      failure = r;
      return r.memory ? false : null;
    }
    const found = { blob: r.blob!, pages: r.pages!, damaged: !!r.damaged, step };
    if (!smallest || found.blob.size < smallest.blob.size) smallest = found;
    const fits = found.blob.size <= target;
    if (fits && (!best || found.blob.size > best.blob.size)) best = found;
    return fits;
  };

  if (!exact) {
    const percent = (1 - target / file.size) * 100;
    let step = (QUICK.find(([limit]) => percent <= limit) ?? QUICK[QUICK.length - 1])[1];
    // Another try only if this one ran out of memory or did not make the file any smaller.
    while ((await run(STEPS[step])) !== null && !((smallest as Found | undefined)?.blob.size! < file.size) && ++step < STEPS.length);
    if (!smallest) return failure ?? { type: "password" };
    const { blob, pages, damaged } = smallest as Found;
    return { type: "done", blob, pages, damaged };
  }

  let low = 0;
  let high = STEPS.length - 1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    // Halving the steps still in range, plus one likely refinement.
    const fits = await run(STEPS[mid], Math.ceil(Math.log2(high - low + 2)) + 1);
    if (fits === null) return failure ?? { type: "password" };
    if (fits) high = mid - 1;
    else low = mid + 1;
  }

  // If that shrank much more than asked, narrow the gap to the step that was too big.
  let tooBig: Step | undefined = STEPS[low - 1];
  for (let i = 0; i < 2 && best && tooBig && best.blob.size < target * 0.85; i++) {
    const between = (a: number, b: number) => Math.sqrt(a * b);
    const mid: Step = tooBig.q
      ? { dpi: Math.round(between(tooBig.dpi, best.step.dpi)), q: Number(between(tooBig.q, best.step.q).toFixed(3)) }
      : { dpi: 1200, q: 0.02 }; // between "pictures untouched" and the first re-encode
    const fits = await run(mid, 2 - i);
    if (fits === null) break;
    if (!fits) tooBig = mid;
    if (!tooBig.q) break;
  }

  const result = best ?? smallest;
  if (!result) return failure!;
  return { type: "done", blob: result.blob, pages: result.pages, damaged: result.damaged };
}
