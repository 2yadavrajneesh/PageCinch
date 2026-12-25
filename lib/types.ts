export type Level = "light" | "balanced" | "strong" | "extreme";

export type Settings = { level: Level; useTarget: boolean; targetMB: string; gray: boolean };

export type Job = {
  id: string;
  file: File;
  status: "waiting" | "working" | "done" | "password" | "error";
  password?: string;
  page?: number;
  total?: number;
  level?: Level;
  blob?: Blob;
  url?: string;
  kept?: boolean; // compression did not help, so the original is offered
  note?: string;
};
