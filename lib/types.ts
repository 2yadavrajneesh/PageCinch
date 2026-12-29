/** For image PDFs: as sharp as possible, fitted to the goal, or as small as possible. */
export const MAX_FILES = 10;

export type Quality = "sharp" | "balanced" | "small";

export type Settings = { goal: "percent" | "size"; percent: number; targetMB: string; gray: boolean; exact: boolean; quality?: Quality };

export const DEFAULTS: Settings = { goal: "percent", percent: 50, targetMB: "20", gray: false, exact: false, quality: "balanced" };

export type Job = {
  id: string;
  file: File;
  addedAt: number;
  status: "waiting" | "working" | "done" | "password" | "error";
  password?: string;
  pages?: number;
  pass?: number;
  page?: number;
  total?: number;
  loading?: boolean; // the engine is being fetched for the first time
  sampling?: boolean; // trying a few pages to choose the setting
  detail?: string; // the engine's own words about a failure
  kind?: "image" | "text" | "mixed"; // what the pages are made of
  asPictures?: boolean; // pages are redrawn as images instead of going through the engine
  progress?: number; // 0 to 1, across all tries
  secondsLeft?: number;
  blob?: Blob;
  url?: string;
  kept?: boolean; // compression did not help, so the original is offered
  name?: string; // chosen for the download, without ".pdf"
  note?: string;
};

export const targetBytes = (s: Settings, size: number) =>
  s.goal === "percent" ? size * (1 - s.percent / 100) : (Number(s.targetMB) || 0) * 1024 * 1024;
