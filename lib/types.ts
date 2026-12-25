export type Level = "light" | "balanced" | "strong" | "extreme";

export type Settings = { level: Level; useTarget: boolean; targetMB: string; gray: boolean };

/** Estimated output bytes per level. `complete` once every level is in, or estimating failed. */
export type Estimate = Partial<Record<Level, number>> & { complete?: boolean };

export type Job = {
  id: string;
  file: File;
  status: "waiting" | "working" | "done" | "password" | "error";
  password?: string;
  pages?: number;
  estimates: { color?: Estimate; gray?: Estimate };
  page?: number;
  total?: number;
  level?: Level;
  blob?: Blob;
  url?: string;
  kept?: boolean; // compression did not help, so the original is offered
  note?: string;
};
