import { describe, expect, it, vi } from "vitest";
import { parseIdea, type IdeaRecord } from "../idea/index.js";
import type { ChangedFile } from "./diff.js";
import { activationCheck, type ActivationInput } from "./activation.js";
import type { OverlayPair } from "./activation-rule.js";

const VPS = "infra/environments/vps/environment.yaml";
const COMMENT =
  "https://github.com/corekraft/kore/issues/1404#issuecomment-7538719398";

const file = (path: string): ChangedFile =>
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

const vpsPair = (flipped: boolean): OverlayPair => ({
  environment: "vps",
  path: VPS,
  before: { features: { "in-cluster-ca": false }, production: true },
  after: {
    features: { "in-cluster-ca": flipped },
    production: true,
  },
});

const ideaText = (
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

const recordOf = (text: string): IdeaRecord =>
  parseIdea("docs/ideas/0100-proof.md", text);

const outcomesWith = (...texts: string[]) => ({
  list: vi.fn(async () => texts.map(recordOf)),
  source: vi.fn(async (record: IdeaRecord) => {
    const found = texts.find((t) => recordOf(t).path === record.path);
    return found ?? "";
  }),
});

const BODY = `Safety pattern: activation\nIdea: 0187\nDecision: ${COMMENT}`;

const input = (overrides: Partial<ActivationInput> = {}): ActivationInput => ({
  files: [file(VPS)],
  body: BODY,
  overlays: [vpsPair(true)],
  requires: vi.fn(async () => []),
  outcomes: outcomesWith(
    ideaText("in-cluster-ca", "vps", "confirmed", "live-run"),
  ),
  clearance: vi.fn(async () => false),
  stop: vi.fn(async () => undefined),
  comment: vi.fn(async () => "a decision"),
  ...overrides,
});

describe("activationCheck passes a flip with its proof and decision", () => {
  it("passes one confirmed live run on the head with one readable Decision line", async () => {
    const result = await activationCheck(input());
    expect(result.refusals).toEqual([]);
    expect(result.flips).toEqual([
      { flag: "in-cluster-ca", environment: "vps", production: true },
    ]);
  });
});

describe("activationCheck refuses a flip with no proof on the head", () => {
  it("refuses when no outcome is recorded for the flag and environment", async () => {
    const result = await activationCheck(input({ outcomes: outcomesWith() }));
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("in-cluster-ca");
  });

  it("refuses a refuted outcome, since only a confirmed one counts", async () => {
    const result = await activationCheck(
      input({
        outcomes: outcomesWith(
          ideaText("in-cluster-ca", "vps", "refuted", "live-run"),
        ),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.length).toBeGreaterThan(0);
  });

  it("refuses when the outcome records cannot be read", async () => {
    const broken = {
      list: vi.fn(async () => {
        throw new Error("docs/ideas cannot be listed");
      }),
      source: vi.fn(),
    };
    const result = await activationCheck(input({ outcomes: broken }));
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("docs/ideas cannot be listed");
  });
});

describe("activationCheck refuses a flip whose requirements are off", () => {
  it("refuses when a flag the flip requires is off in the head overlay", async () => {
    const result = await activationCheck(
      input({
        requires: vi.fn(async () => ["platform-shared-gateway"]),
        overlays: [
          {
            ...vpsPair(true),
            after: {
              features: {
                "in-cluster-ca": true,
                "platform-shared-gateway": false,
              },
              production: true,
            },
          },
        ],
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("platform-shared-gateway");
  });

  it("refuses when the catalog requirements cannot be read", async () => {
    const result = await activationCheck(
      input({
        requires: vi.fn(async () => {
          throw new Error("infra/catalog/flags.yaml cannot be read");
        }),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("cannot be read");
  });
});

describe("activationCheck refuses under the owner's stop", () => {
  it("refuses every flip while the owner's hold all stands", async () => {
    const result = await activationCheck(
      input({
        stop: vi.fn(
          async () => "The owner's hold all stands since 2026-12-09.",
        ),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("hold all stands");
  });

  it("refuses when the owner's stop cannot be read", async () => {
    const result = await activationCheck(
      input({
        stop: vi.fn(async () => {
          throw new Error("issue 1923 cannot be read");
        }),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("issue 1923 cannot be read");
  });
});

describe("activationCheck refuses a production flip without a readable Decision", () => {
  it("refuses a production overlay whose body has no Decision line", async () => {
    const result = await activationCheck(
      input({ body: "Safety pattern: activation\nIdea: 0187" }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("Decision:");
  });

  it("refuses a body with two Decision lines", async () => {
    const result = await activationCheck(
      input({ body: `${BODY}\nDecision: ${COMMENT}` }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("one Decision");
  });

  it("refuses a Decision line that is not a comment link in this repository", async () => {
    const result = await activationCheck(
      input({
        body: "Safety pattern: activation\nIdea: 0187\nDecision: see the notes",
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("Decision:");
  });

  it("refuses a Decision comment that cannot be read", async () => {
    const result = await activationCheck(
      input({ comment: vi.fn(async () => undefined) }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("cannot be read");
  });

  it("refuses a Decision comment that cannot be fetched", async () => {
    const result = await activationCheck(
      input({
        comment: vi.fn(async () => {
          throw new Error("HTTP 404");
        }),
      }),
    );
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("cannot be read");
  });
});

describe("activationCheck stops at a structural refusal", () => {
  it("refuses a second changed value and reads no outcome", async () => {
    const outcomes = outcomesWith(
      ideaText("in-cluster-ca", "vps", "confirmed", "live-run"),
    );
    const pair: OverlayPair = {
      ...vpsPair(true),
      after: {
        features: { "in-cluster-ca": true },
        production: true,
        images: { api: "2" },
      },
      before: {
        features: { "in-cluster-ca": false },
        production: true,
        images: { api: "1" },
      },
    };
    const result = await activationCheck(input({ overlays: [pair], outcomes }));
    expect(result.flips).toEqual([]);
    expect(result.refusals.join(" ")).toContain("images");
    expect(outcomes.list).not.toHaveBeenCalled();
  });
});
