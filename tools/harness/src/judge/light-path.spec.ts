import { describe, expect, it } from "vitest";
import type { Pattern } from "./declaration.js";
import {
  LIGHT_PATH_FLAG,
  LIGHT_PATTERNS,
  PROTECTED_PATHS,
  classifyLightPath,
  type FlagValueEdit,
  type LightPathFacts,
} from "./light-path.js";

const lightFacts: LightPathFacts = {
  flagOn: true,
  pattern: "no-behaviour-change",
  changedPaths: ["tools/harness/src/flow/report.ts"],
  flagValueEdits: [],
  loopChallengeRequested: false,
};

function factsWith(change: Partial<LightPathFacts>): LightPathFacts {
  return { ...lightFacts, ...change };
}

const newFlagOff: FlagValueEdit = {
  file: "infra/environments/local/environment.yaml",
  flag: "prometheus-disk-alerts",
  change: "added",
  value: false,
};

const protectedSamples: readonly [entry: string, path: string][] = [
  [".claude/**", ".claude/agents/judge.md"],
  [".github/**", ".github/workflows/full.yml"],
  ["AGENTS.md", "AGENTS.md"],
  [".mise.toml", ".mise.toml"],
  ["skills/**", "skills/bin/harness.mjs"],
  ["tools/harness/src/judge/**", "tools/harness/src/judge/precheck.ts"],
  [
    "tools/harness/src/cli/judge-*.ts",
    "tools/harness/src/cli/judge-approve-command.ts",
  ],
  [
    "tools/harness/src/cli/review-*.ts",
    "tools/harness/src/cli/review-run-command.ts",
  ],
  [
    "tools/harness/src/cli/pr-open-review.ts",
    "tools/harness/src/cli/pr-open-review.ts",
  ],
  [
    "tools/harness/src/cli/flag-*.ts",
    "tools/harness/src/cli/flag-activate-command.ts",
  ],
  [
    "tools/harness/src/cli/queue-merge*.ts",
    "tools/harness/src/cli/queue-merge.ts",
  ],
  [
    "tools/harness/src/cli/orchestrate*.ts",
    "tools/harness/src/cli/orchestrate-tick.ts",
  ],
  [
    "tools/harness/src/cli/decision*.ts",
    "tools/harness/src/cli/decision-commands.ts",
  ],
  [
    "tools/harness/src/cli/guardrail*.ts",
    "tools/harness/src/cli/guardrail-commands.ts",
  ],
  [
    "tools/harness/src/cli/session*.ts",
    "tools/harness/src/cli/session-exec.ts",
  ],
  ["tools/harness/src/queue/**", "tools/harness/src/queue/merge.ts"],
  ["tools/harness/src/hook/**", "tools/harness/src/hook/guard.ts"],
  [
    "tools/harness/src/guardrail/**",
    "tools/harness/src/guardrail/inventory.ts",
  ],
  ["tools/harness/src/ruleset/**", "tools/harness/src/ruleset/sync.ts"],
  ["tools/harness/src/decision/**", "tools/harness/src/decision/matcher.ts"],
  [
    "tools/harness/src/orchestrator/**",
    "tools/harness/src/orchestrator/idea-run.ts",
  ],
  ["tools/harness/src/flag/**", "tools/harness/src/flag/activate.ts"],
  ["tools/harness/src/evidence/**", "tools/harness/src/evidence/read.ts"],
  ["tools/harness/src/session/**", "tools/harness/src/session/role-token.ts"],
  [
    "tools/harness/src/marker-author/**",
    "tools/harness/src/marker-author/known-accounts.ts",
  ],
  ["tools/harness/src/sender/**", "tools/harness/src/sender/review.ts"],
  ["tools/harness/src/idea/tier.ts", "tools/harness/src/idea/tier.ts"],
  [
    "docs/**/decisions/0215-*.md",
    "docs/decisions/0215-the-delivery-loop-improves-itself-inside-an-owner-charter.md",
  ],
  [
    "docs/**/decisions/0222-*.md",
    "docs/decisions/0222-the-owner-keeps-only-money.md",
  ],
  ["tools/kore/.husky/**", "tools/kore/.husky/build-harness-bundle.sh"],
];

describe("classifyLightPath keeps a pull request light", () => {
  it("is light when the flag is on, the pattern is light and nothing else trips", () => {
    expect(classifyLightPath(lightFacts)).toEqual({ light: true, reasons: [] });
  });

  it("is light for the feature-flagged pattern", () => {
    expect(
      classifyLightPath(factsWith({ pattern: "feature-flagged" })),
    ).toEqual({ light: true, reasons: [] });
  });

  it("is light when an overlay adds a new flag set to false", () => {
    expect(
      classifyLightPath(factsWith({ flagValueEdits: [newFlagOff] })),
    ).toEqual({ light: true, reasons: [] });
  });

  it("names the light-path flag and the two light patterns", () => {
    expect(LIGHT_PATH_FLAG).toBe("light-path");
    expect(LIGHT_PATTERNS).toEqual(["no-behaviour-change", "feature-flagged"]);
  });
});

describe("classifyLightPath takes the full path, with its reason, when the flag is off", () => {
  it("names the light-path flag in the reason", () => {
    expect(classifyLightPath(factsWith({ flagOn: false }))).toEqual({
      light: false,
      reasons: [expect.stringContaining("`light-path`")],
    });
  });
});

describe("classifyLightPath takes the full path, with its reason, for each pattern", () => {
  it.each<Pattern>([
    "dark-launched",
    "branch-by-abstraction",
    "expand-contract",
    "none",
    "activation",
  ])("refuses the %s pattern and names it", (pattern) => {
    expect(classifyLightPath(factsWith({ pattern }))).toEqual({
      light: false,
      reasons: [expect.stringContaining(`\`${pattern}\``)],
    });
  });

  it("refuses a pull request with no declared pattern and says to declare one", () => {
    expect(classifyLightPath(factsWith({ pattern: undefined }))).toEqual({
      light: false,
      reasons: [expect.stringContaining("Safety pattern:")],
    });
  });
});

describe("classifyLightPath refuses a changed path on the protected list", () => {
  it.each(protectedSamples)(
    "refuses %s with the path that matched it",
    (entry, path) => {
      expect(classifyLightPath(factsWith({ changedPaths: [path] }))).toEqual({
        light: false,
        reasons: [expect.stringContaining(`\`${entry}\``)],
      });
    },
  );

  it("holds one protected entry for every sample above", () => {
    const byName = (a: string, b: string) => a.localeCompare(b);
    expect([...PROTECTED_PATHS].sort(byName)).toEqual(
      protectedSamples.map(([entry]) => entry).sort(byName),
    );
  });

  it.each([
    [".claude/.local-settings.json", ".claude/**"],
    ["tools/harness/src/hook/.guard.ts", "tools/harness/src/hook/**"],
  ])("refuses the dotfile %s under the protected entry %s", (path, entry) => {
    expect(classifyLightPath(factsWith({ changedPaths: [path] }))).toEqual({
      light: false,
      reasons: [expect.stringContaining(`\`${entry}\``)],
    });
  });

  it("leaves the paths outside the protected list light", () => {
    const unprotected = [
      "tools/harness/src/cli/pr-check.ts",
      "tools/harness/src/flow/report.ts",
      "tools/harness/src/session-report.ts",
      "tools/kore/src/platform/ingress.ts",
      "docs/domains/factory/decisions/0204-code-and-config-carry-no-comments.md",
      "docs/index.md",
      "infra/environments/local/environment.yaml",
    ];
    expect(classifyLightPath(factsWith({ changedPaths: unprotected }))).toEqual(
      { light: true, reasons: [] },
    );
  });

  it("refuses a light pull request for each protected path it changes", () => {
    const verdict = classifyLightPath(
      factsWith({
        changedPaths: [
          "AGENTS.md",
          "tools/harness/src/flow/report.ts",
          ".mise.toml",
        ],
      }),
    );
    expect(verdict.light).toBe(false);
    expect(verdict.reasons).toHaveLength(2);
  });
});

describe("classifyLightPath refuses an overlay or catalog edit to a flag value", () => {
  it("refuses a new flag set to true", () => {
    const edit: FlagValueEdit = { ...newFlagOff, value: true };
    expect(classifyLightPath(factsWith({ flagValueEdits: [edit] }))).toEqual({
      light: false,
      reasons: [expect.stringContaining("`prometheus-disk-alerts`")],
    });
  });

  it("refuses a changed flag value and names the file", () => {
    const edit: FlagValueEdit = { ...newFlagOff, change: "changed" };
    expect(classifyLightPath(factsWith({ flagValueEdits: [edit] }))).toEqual({
      light: false,
      reasons: [expect.stringContaining(newFlagOff.file)],
    });
  });

  it("refuses a removed flag value", () => {
    const edit: FlagValueEdit = {
      ...newFlagOff,
      change: "removed",
      value: true,
    };
    expect(classifyLightPath(factsWith({ flagValueEdits: [edit] }))).toEqual({
      light: false,
      reasons: [expect.stringContaining("removed")],
    });
  });
});

describe("classifyLightPath refuses a pull request that asks for a loop challenge", () => {
  it("takes the full path, with its reason, when the precheck asks for a challenge", () => {
    expect(
      classifyLightPath(factsWith({ loopChallengeRequested: true })),
    ).toEqual({
      light: false,
      reasons: [expect.stringContaining("loop challenge")],
    });
  });
});

describe("classifyLightPath gives every reason that applies at once", () => {
  it("returns the flag, the protected path and the challenge together", () => {
    const verdict = classifyLightPath({
      flagOn: false,
      pattern: "no-behaviour-change",
      changedPaths: ["AGENTS.md"],
      flagValueEdits: [],
      loopChallengeRequested: true,
    });
    expect(verdict.light).toBe(false);
    expect(verdict.reasons).toHaveLength(3);
  });
});
