export const SAFETY_PATTERNS = [
  "no-behaviour-change",
  "feature-flagged",
  "dark-launched",
  "expand-contract",
] as const;

export const ACCEPTED_PATTERNS: readonly string[] = [
  ...SAFETY_PATTERNS,
  "branch-by-abstraction",
];

export const ACTIVATION = "activation";
