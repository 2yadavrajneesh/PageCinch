import { runTask, type Result } from "./engine";
import { samplePages } from "./sample";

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

// For files too short to sample: the step that usually lands near each percentage.
const QUICK: [percent: number, step: number][] = [[30, 3], [60, 4], [80, 5], [87, 6], [92, 7], [100, 8]];

type Found = { blob: Blob; pages: number; damaged: boolean; step: Step };
type Failure = Extract<Result, { type: "error" }>;
export type Outcome = ({ type: "done" } & Omit<Found, "step">) | { type: "password" } | Failure;

/**
 * Cuts a few pages into a small file and compresses that, to predict the size of the whole result.
 * Returns nothing when the file is short, or the pages picked do not stand for the rest.
 */
async function sampler(file: Blob, { gray, password }: { gray: boolean; password?: string }, signal: AbortSignal, onSampling: () => void) {
  const pages = await samplePages(file, password).catch(() => undefined);
  if (!pages) return;
  onSampling();
  const cut = await runTask({ file, step: STEPS[0], gray: false, password, pages: pages.list }, signal, onSampling);
  const sample = cut.type === "done" ? cut.blob! : undefined;
  // Sampled pages that are far lighter than average say nothing about the heavy ones.
  if (!sample || (sample.size * pages.total) / pages.count < file.size * 0.3) return;

  const seen = new Map<string, number | undefined>();
  return async (step: Step) => {
    const key = `${step.dpi} ${step.q}`;
    if (!seen.has(key)) {
      const r = await runTask({ file: sample, step, gray }, signal, onSampling);
      seen.set(key, r.type === "done" ? (file.size * r.blob!.size) / sample.size : undefined);
    }
    return seen.get(key);
  };
}

type Predict = (step: Step) => Promise<number | undefined>;

/** A setting halfway between two others. */
const between = (a: Step, b: Step): Step => ({
  dpi: Math.round(Math.sqrt(a.dpi * b.dpi)),
  q: Number(Math.sqrt(a.q * b.q).toFixed(3)),
});

/**
 * The gentlest setting predicted to fit, starting the search from the usual step for the goal.
 * Returns it with the steps to fall back on, gentlest first, if the whole file comes out bigger.
 */
async function choose(predict: Predict, target: number, guess: number) {
  const limit = target * 0.95; // a little room for error
  const fits = async (step: Step) => {
    const bytes = await predict(step);
    return bytes !== undefined && bytes <= limit;
  };
  const last = STEPS.length - 1;
  let i = Math.max(guess, 1);
  if (await fits(STEPS[i])) while (i > 1 && (await fits(STEPS[i - 1]))) i--;
  else while (i < last && !(await fits(STEPS[++i])));

  // Where one step overshoots by a lot, try settings between it and the gentler one.
  let step = STEPS[i];
  if (i > 1 && (await fits(step))) {
    let tooBig = STEPS[i - 1];
    for (let n = 0; n < 2 && (await predict(step))! < target * 0.8; n++) {
      const mid = between(tooBig, step);
      if (await fits(mid)) step = mid;
      else tooBig = mid;
    }
  }
  return { step, predicted: await predict(step), fallbacks: STEPS.slice(step === STEPS[i] ? i + 1 : i) };
}

/**
 * One try picks its step from a sample of pages. Exact mode finds the gentlest step whose result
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
  onSampling: () => void,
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
    const predict = percent > 0 ? await sampler(file, options, signal, onSampling) : undefined;
    const chosen = predict && (await choose(predict, target, step));
    if (chosen) {
      // The loop below moves on from here through the stronger steps if this one fails.
      step = STEPS.length - chosen.fallbacks.length - 1;
    }
    // Another try only if this one ran out of memory or did not make the file any smaller.
    let next: Step | undefined = chosen?.step ?? STEPS[step];
    while (next && (await run(next)) !== null && !((smallest as Found | undefined)?.blob.size! < file.size)) next = STEPS[++step];

    // Missed after all: correct the prediction by what really came out, and try once more.
    const first = smallest as Found | undefined;
    if (predict && chosen?.predicted && first?.step === chosen.step && first.blob.size > target && chosen.fallbacks.length) {
      const off = first.blob.size / chosen.predicted;
      let retry = 0;
      while (retry < chosen.fallbacks.length - 1 && ((await predict(chosen.fallbacks[retry])) ?? 0) * off > target) retry++;
      await run(chosen.fallbacks[retry]);
    }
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
