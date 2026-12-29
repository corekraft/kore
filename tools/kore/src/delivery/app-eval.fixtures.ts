import type { AppSource } from "./app-source.js";
import type { FlagDeclaration, FlagsManifest } from "./flags-manifest.js";

export const EMPTY_PLAN = {
  release: "none",
  migrationsPath: null,
  migrations: [],
  contract: null,
  n1: "not-applicable",
};

export const digest = `sha256:${"d".repeat(64)}`;
export const version = "1.2.3+abc1234";
export const today = "2026-11-23";

export const flag = (name: string): FlagDeclaration => ({
  name,
  default: false,
  owner: "checkout-team",
  safetyPattern: "feature-flagged",
  expiry: "2027-06-30",
  rollout: { kind: "flag", criteria: ["errors-low"], soakHours: 4 },
});

export const HEAD_TEXT = "head flags.yaml";
export const BASE_TEXT = "base flags.yaml";
export const head: FlagsManifest = {
  service: "leads",
  flags: [flag("leads.kept"), flag("leads.new-checkout")],
};
export const base: FlagsManifest = {
  service: "leads",
  flags: [flag("leads.kept")],
};

export const source: AppSource = {
  flagsText: async () => HEAD_TEXT,
  baseFlagsText: async () => BASE_TEXT,
  trackedPaths: async () => ["flags.yaml", "src/app.ts"],
  changedPaths: async () => ["src/app.ts", "flags.yaml"],
  changes: async () => [],
  headText: async () => "",
  commits: async () => [],
  headMessage: async () => "feat: add\n\nSafety-pattern: feature-flagged\n",
  headSha: async () => "",
};
