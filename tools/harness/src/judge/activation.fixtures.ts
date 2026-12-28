import { vi } from "vitest";
import { parseIdea, type IdeaRecord } from "../idea/index.js";
import type { ChangedFile } from "./diff.js";
import type { ActivationInput, OverlayName } from "./activation.js";
import type { OverlayPair } from "./activation-rule.js";

export const VPS = "infra/environments/vps/environment.yaml";
export const COMMENT =
  "https://github.com/corekraft/kore/issues/1404#issuecomment-7538719398";

export const file = (path: string): ChangedFile =>
  ({
    path,
    previousPath: path,
    status: "modified",
    deleted: false,
    added: [],
    addedLines: [],
    removed: 0,
    netRemoved: 0,
    after: [],
    trail: [],
  }) as ChangedFile;

export const vpsPair = (flipped: boolean): OverlayPair => ({
  environment: "vps",
  path: VPS,
  before: { features: { "in-cluster-ca": false }, production: true },
  after: {
    features: { "in-cluster-ca": flipped },
    production: true,
  },
});

export const ideaText = (
  flag: string,
  environment: string,
  result: string,
  source: string,
) =>
  [
    "---",
    "summary: proof",
    "hypothesis: a hypothesis",
    "expected-outcome: the expected result",
    "measurement: a measurement",
    "safety-pattern: feature-flagged",
    "date: 2026-12-09",
    "outcome: confirmed",
    "---",
    "",
    "# Idea 0100: proof",
    "",
    "## Outcome",
    "",
    `- Result: ${result}`,
    "- Kind: verification",
    `- Source: ${source}`,
    `- Flag: ${flag}`,
    `- Environment: ${environment}`,
    "- Recorded: 2026-12-09",
    "",
  ].join("\n");

export const recordOf = (text: string): IdeaRecord =>
  parseIdea("docs/ideas/0100-proof.md", text);

export const outcomesWith = (...texts: string[]) => ({
  list: vi.fn(async () => texts.map(recordOf)),
  source: vi.fn(async (record: IdeaRecord) => {
    const found = texts.find((t) => recordOf(t).path === record.path);
    return found ?? "";
  }),
});

export const RECORDS = "infra/activations.yaml";
export const NONPROD = "infra/environments/nonprod/environment.yaml";

export const entryPair = (
  proof: string,
  environment = "vps",
): ActivationInput["records"] => ({
  path: RECORDS,
  before: { activations: [] },
  after: {
    activations: [
      {
        flag: "in-cluster-ca",
        environment,
        activatedAt: "2026-12-23T10:00:00.000Z",
        proof,
      },
    ],
  },
});

export const nonprodPair = (flipped: boolean): OverlayPair => ({
  environment: "nonprod",
  path: NONPROD,
  before: { features: { "in-cluster-ca": false }, production: false },
  after: { features: { "in-cluster-ca": flipped }, production: false },
});

export const BODY = `Safety pattern: activation\nIdea: 0187\nDecision: ${COMMENT}`;

const namedOf = (pair: OverlayPair): OverlayName => {
  const context = pair.after?.["kubeContext"];
  return typeof context === "string"
    ? { environment: pair.environment, kubeContext: context }
    : { environment: pair.environment };
};

export const input = (
  overrides: Partial<ActivationInput> = {},
): ActivationInput => {
  const overlays = overrides.overlays ?? [vpsPair(true)];
  return {
    files: [file(VPS), file(RECORDS)],
    body: BODY,
    overlays,
    records: entryPair("0100"),
    requires: vi.fn(async () => []),
    outcomes: outcomesWith(
      ideaText("in-cluster-ca", "vps", "confirmed", "live-run"),
    ),
    clearance: vi.fn(async () => false),
    stop: vi.fn(async () => undefined),
    comment: vi.fn(async () => "a decision"),
    environments: async () => overlays.map(namedOf),
    ...overrides,
  };
};
