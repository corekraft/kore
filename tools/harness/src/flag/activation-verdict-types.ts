export type Origin = "platform" | "app";

export interface Series {
  origin: Origin;
  values: ReadonlyArray<number | null>;
}

export interface RequestSeries {
  total?: Series | undefined;
  serverErrors?: Series | undefined;
  p95Ms?: Series | undefined;
}

export interface ActivationBaseline {
  spanMs: number;
  restarts?: Series | undefined;
  requests?: RequestSeries | undefined;
}

export interface ActivationWindow {
  kind: "dark" | "flag-proof";
  spanMs: number;
  minReplicas: number;
  replicasAvailable?: Series | undefined;
  restarts?: Series | undefined;
  rolloutFailed?: Series | undefined;
  ready?: Series | undefined;
  freeDisk?: Series | undefined;
  scrapeUp?: Series | undefined;
  collectorDropped?: Series | undefined;
  collectorRefused?: Series | undefined;
  requests: RequestSeries | null;
  baseline?: ActivationBaseline | undefined;
}

export type Verdict = "confirmed" | "refuted" | "inconclusive";

export interface ActivationVerdict {
  verdict: Verdict;
  cause: string;
  evidence: {
    set: "availability" | "availability+requests";
    signals: string[];
  };
  baseline: "used" | "absent" | "unusable";
  errorRatio?: { errors: number; requests: number; ratio: number } | undefined;
}

export const ACTIVATION_DEFAULTS = {
  maxErrorRatio: 0.05,
  errorRatioAboveBaseline: 0.02,
  p95BaselineMultiple: 2,
  p95FloorMs: 250,
  minRequests: 100,
  minDarkSpanMs: 30 * 60_000,
  minFlagProofSpanMs: 60 * 60_000,
  failedMeasurementTolerance: 3,
  minFreeDiskRatio: 0.2,
} as const;
