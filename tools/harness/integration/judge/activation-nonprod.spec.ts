import { describe, expect, it, vi } from "vitest";
import { parseIdea } from "../../src/idea/index.js";
import {
  activationCheck,
  type ActivationInput,
  type ChangedFile,
  type OverlayPair,
} from "../../src/judge/index.js";

const FLAG = "ingress-agentgateway";
const BODY =
  "Safety pattern: activation\nDecision: https://github.com/corekraft/kore/issues/4978#issuecomment-7649384978";

const RECORDS = "infra/activations.yaml";

const recordsFile = (): ChangedFile =>
  ({ path: RECORDS, status: "modified", deleted: false }) as ChangedFile;

const recordsPair = (...environments: string[]) =>
  ({
    path: RECORDS,
    before: { activations: [] },
    after: {
      activations: environments.map((environment) => ({
        flag: FLAG,
        environment,
        activatedAt: "2026-12-23T10:00:00.000Z",
        proof: "0100",
      })),
    },
  }) as NonNullable<ActivationInput["records"]>;

const path = (environment: string) =>
  `infra/environments/${environment}/environment.yaml`;

const file = (environment: string) =>
  ({
    path: path(environment),
    status: "modified",
    deleted: false,
  }) as ChangedFile;

const pair = (environment: string, production: boolean): OverlayPair => ({
  environment,
  path: path(environment),
  before: { features: { [FLAG]: false }, production },
  after: { features: { [FLAG]: true }, production },
});

const greenNonprodRun = (environment: string) =>
  `---\nsummary: proof\nhypothesis: a hypothesis\nexpected-outcome: the expected result\nmeasurement: a measurement\nsafety-pattern: feature-flagged\ndate: 2026-12-12\noutcome: confirmed\n---\n\n# Idea 0100: proof\n\n## Outcome\n\n- Result: confirmed\n- Kind: verification\n- Source: live-run\n- Flag: ${FLAG}\n- Environment: ${environment}`;

const outcomesWith = (text: string) => {
  const record = parseIdea("docs/ideas/0100-proof.md", text);
  return { list: vi.fn(async () => [record]), source: vi.fn(async () => text) };
};

const input = (overrides: Partial<ActivationInput> = {}): ActivationInput => {
  const overlays = overrides.overlays ?? [pair("prod", true)];
  return {
    files: [file("prod"), recordsFile()],
    body: BODY,
    overlays,
    environments: async () =>
      overlays.map(({ environment }) => ({ environment })),
    records: recordsPair("prod"),
    requires: vi.fn(async () => []),
    outcomes: outcomesWith(greenNonprodRun("kore-nonprod")),
    clearance: vi.fn(async () => false),
    nonprodAccepted: vi.fn(async () => true),
    stop: vi.fn(async () => undefined),
    comment: vi.fn(async () => "a decision"),
    ...overrides,
  };
};

describe("activationCheck refuses a flip in prod from a green run on nonprod while nonprod-clears-prod is off", () => {
  it("refuses with only the refusal it gives without the nonprod clearance", async () => {
    const result = await activationCheck(
      input({ nonprodAccepted: vi.fn(async () => false) }),
    );
    expect(result).toEqual({
      flips: [],
      refusals: [
        `No confirmed verification outcome of ${FLAG} in prod is recorded on the head`,
      ],
    });
  });
});

describe("activationCheck accepts a flip in prod from a green run on nonprod", () => {
  it("passes a prod flip with one Decision line while nonprod-clears-prod is on", async () => {
    const result = await activationCheck(input());
    expect(result.refusals).toEqual([]);
    expect(result.flips).toEqual([
      { flag: FLAG, environment: "prod", production: true },
    ]);
  });

  it("refuses one pull request that flips nonprod and prod together, since a production activation holds one turn-on", async () => {
    const result = await activationCheck(
      input({
        files: [file("nonprod"), file("prod"), recordsFile()],
        overlays: [pair("nonprod", false), pair("prod", true)],
        records: recordsPair("prod"),
        outcomes: outcomesWith(greenNonprodRun("nonprod")),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain(
      "a production activation holds one turn-on; this PR turns on 2",
    );
  });
});
