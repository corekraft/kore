import type { Result } from "../outcome/index.js";

export interface WindowRecord {
  path: string;
  flag: string;
  environment: string;
  kind: "verification";
  result: Result;
  digest: string;
  start: string;
  end: string;
}

export interface AppFlagWindows {
  list(flag: string, environment: string): Promise<WindowRecord[]>;
}

export const UNRECORDED_WINDOWS: AppFlagWindows = {
  list: () => Promise.resolve([]),
};

export interface ProofSources {
  isAppFlag(flag: string): boolean;
  windows: AppFlagWindows;
}

export const NO_SOURCES: ProofSources = {
  isAppFlag: () => false,
  windows: UNRECORDED_WINDOWS,
};
