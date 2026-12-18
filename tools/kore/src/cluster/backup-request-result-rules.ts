import type { BackupRequestObject } from "./backup-request.js";

export interface ResultJob {
  metadata: {
    name: string;
    creationTimestamp?: string;
    labels?: Record<string, string>;
  };
  spec?: { template?: { spec?: { containers?: { args?: string[] }[] } } };
  status?: {
    conditions?: { type: string; status: string; reason?: string }[];
    completionTime?: string;
  };
}

export interface Verdict {
  phase: "Succeeded" | "Failed";
  message: string;
}

export async function verdictOf(
  _item: BackupRequestObject,
  _job: ResultJob | undefined,
  _freshness: () => Promise<Record<string, string> | undefined>,
  _now: Date,
): Promise<Verdict | undefined> {
  throw new Error("verdictOf is not written yet");
}
