import type { ManifestEntry } from "../flag/index.js";
import type { ChangedFile } from "./diff.js";
import type { RetirementFacts } from "./retire-precheck.js";

export const FLAG = "ingress-agentgateway";
export const OTHER = "vps-only-flag";
export const OVERLAY = "infra/environments/local/environment.yaml";
export const CATALOG = "infra/catalog/flags.yaml";

export const fileWith = (
  path: string,
  removed: string[],
  added: string[] = [],
): ChangedFile => ({
  path,
  previousPath: path,
  status: "modified",
  deleted: false,
  added,
  addedLines: [],
  removed: removed.length,
  netRemoved: removed.length,
  after: [],
  trail: [
    ...removed.map((text) => ({
      kind: "removed" as const,
      text,
      start: false,
    })),
    ...added.map((text) => ({ kind: "added" as const, text, start: false })),
  ],
});

export const entry = (
  overrides: Partial<ManifestEntry> = {},
): ManifestEntry => ({
  name: FLAG,
  kind: "feature",
  applies: ["local"],
  requires: [],
  pending: false,
  notApplicable: [],
  ...overrides,
});

export const ready: RetirementFacts = {
  flag: FLAG,
  mode: "removed",
  ruleOn: true,
  onAtBase: true,
  entry: entry(),
  activated: true,
  outcome: "proven",
  expandStep: 547,
  expandMerged: true,
  overlayAtHead: true,
};
