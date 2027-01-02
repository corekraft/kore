import type { Pattern } from "./declaration.js";

export const LIGHT_PATH_FLAG = "light-path";

export const LIGHT_PATTERNS: readonly Pattern[] = [
  "no-behaviour-change",
  "feature-flagged",
];

export const PROTECTED_PATHS: readonly string[] = [
  ".claude/**",
  ".github/**",
  "AGENTS.md",
  "docs/principles/**",
  ".mise.toml",
  "skills/**",
  "tools/harness/src/judge/**",
  "tools/harness/src/cli/judge-*.ts",
  "tools/harness/src/cli/review-*.ts",
  "tools/harness/src/cli/pr-open-review.ts",
  "tools/harness/src/cli/flag-*.ts",
  "tools/harness/src/cli/queue-merge*.ts",
  "tools/harness/src/cli/orchestrate*.ts",
  "tools/harness/src/cli/decision*.ts",
  "tools/harness/src/cli/guardrail*.ts",
  "tools/harness/src/cli/session*.ts",
  "tools/harness/src/queue/**",
  "tools/harness/src/hook/**",
  "tools/harness/src/guardrail/**",
  "tools/harness/src/ruleset/**",
  "tools/harness/src/decision/**",
  "tools/harness/src/orchestrator/**",
  "tools/harness/src/flag/**",
  "tools/harness/src/evidence/**",
  "tools/harness/src/session/**",
  "tools/harness/src/marker-author/**",
  "tools/harness/src/sender/**",
  "tools/harness/src/idea/tier.ts",
  "docs/**/decisions/0215-*.md",
  "docs/**/decisions/0222-*.md",
  "tools/kore/.husky/**",
];

export type FlagValueEdit = {
  file: string;
  flag: string;
  change: "added" | "changed" | "removed";
  value?: boolean;
};

export type LightPathFacts = {
  flagOn: boolean;
  pattern: Pattern | undefined;
  changedPaths: readonly string[];
  flagValueEdits: readonly FlagValueEdit[];
  loopChallengeRequested: boolean;
};

export type LightPathVerdict = {
  light: boolean;
  reasons: string[];
};

export function classifyLightPath(facts: LightPathFacts): LightPathVerdict {
  const reasons = [
    ...flagReasons(facts.flagOn),
    ...patternReasons(facts.pattern),
    ...protectedReasons(facts.changedPaths),
    ...facts.flagValueEdits.filter(refusesLight).map(flagValueReason),
    ...challengeReasons(facts.loopChallengeRequested),
  ];
  return { light: reasons.length === 0, reasons };
}

function flagReasons(flagOn: boolean): string[] {
  return flagOn
    ? []
    : [
        `The \`${LIGHT_PATH_FLAG}\` flag is off, so this pull request takes the full path. The flag turns on with \`harness flag activate\` after its proof is recorded.`,
      ];
}

function patternReasons(pattern: Pattern | undefined): string[] {
  if (pattern === undefined) {
    return [
      "No safety pattern is declared, so this pull request takes the full path. Add one `Safety pattern:` line to the PR body.",
    ];
  }
  return LIGHT_PATTERNS.includes(pattern)
    ? []
    : [
        `The safety pattern is \`${pattern}\`, so this pull request takes the full path. Only no-behaviour-change and feature-flagged take the light path; declare one of them on the \`Safety pattern:\` line only when the change fits it.`,
      ];
}

export function protectedPathEntry(path: string): string | undefined {
  return PROTECTED_PATHS.find((glob) =>
    segmentsMatch(glob.split("/"), path.split("/")),
  );
}

function protectedReasons(paths: readonly string[]): string[] {
  return paths.flatMap((path) => {
    const entry = protectedPathEntry(path);
    return entry === undefined
      ? []
      : [
          `\`${path}\` matches the protected path \`${entry}\`, so this pull request takes the full path.`,
        ];
  });
}

function refusesLight(edit: FlagValueEdit): boolean {
  return !(edit.change === "added" && edit.value === false);
}

function flagValueReason(edit: FlagValueEdit): string {
  const value = edit.value === undefined ? "" : ` (value ${edit.value})`;
  return `\`${edit.flag}\` in \`${edit.file}\` is ${edit.change}${value}. Only a new flag set to false keeps the light path, so this pull request takes the full path.`;
}

function challengeReasons(requested: boolean): string[] {
  return requested
    ? [
        "The precheck asks for a loop challenge, so this pull request takes the full path.",
      ]
    : [];
}

function segmentsMatch(
  glob: readonly string[],
  path: readonly string[],
): boolean {
  const [head, ...restGlob] = glob;
  if (head === undefined) {
    return path.length === 0;
  }
  if (head === "**") {
    return (
      segmentsMatch(restGlob, path) ||
      (path.length > 0 && segmentsMatch(glob, path.slice(1)))
    );
  }
  const [segment, ...restPath] = path;
  return (
    segment !== undefined &&
    segmentMatches(head, segment) &&
    segmentsMatch(restGlob, restPath)
  );
}

function segmentMatches(pattern: string, segment: string): boolean {
  const star = pattern.indexOf("*");
  if (star < 0) {
    return pattern === segment;
  }
  const before = pattern.slice(0, star);
  const after = pattern.slice(star + 1);
  return (
    segment.length >= before.length + after.length &&
    segment.startsWith(before) &&
    segment.endsWith(after)
  );
}
