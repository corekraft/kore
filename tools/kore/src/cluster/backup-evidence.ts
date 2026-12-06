export type DrillSource = "controller" | "weekly-canary";

export type DrillResult = "passed" | "failed";

export interface DrillEvidenceRecord {
  source: DrillSource;
  time: string;
  database: string;
  result: DrillResult;
}

export interface DrillEvidence {
  append(record: DrillEvidenceRecord): Promise<void>;
  read(): Promise<readonly DrillEvidenceRecord[]>;
}

export type DrillEvidenceReader = Pick<DrillEvidence, "read">;
