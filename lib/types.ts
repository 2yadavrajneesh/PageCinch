export type Settings = { goal: "percent" | "size"; percent: number; targetMB: string; gray: boolean; exact: boolean };

export const DEFAULTS: Settings = { goal: "percent", percent: 50, targetMB: "20", gray: false, exact: false };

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
  blob?: Blob;
  url?: string;
  kept?: boolean; // compression did not help, so the original is offered
  note?: string;
};

export const targetBytes = (s: Settings, size: number) =>
  s.goal === "percent" ? size * (1 - s.percent / 100) : (Number(s.targetMB) || 0) * 1024 * 1024;
