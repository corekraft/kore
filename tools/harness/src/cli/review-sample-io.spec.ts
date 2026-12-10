import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BranchReview,
  classifyLightPath,
  parseDeclaration,
  type BranchReviewPorts,
  type ReviewPorts,
} from "../judge/index.js";
import { readOverlay } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { openJudgeLedger } from "./judge-shared.js";
import { samplePorts } from "./review-sample-io.js";
import { sessionReviewPorts } from "./review-run-io.js";

vi.mock("../judge/index.js", async (original) => ({
  ...(await original<typeof import("../judge/index.js")>()),
  BranchReview: vi.fn(),
  parseDeclaration: vi.fn(),
  classifyLightPath: vi.fn(),
}));
vi.mock("../flag/index.js", () => ({
  LOCAL_ENVIRONMENT: "local",
  readOverlay: vi.fn(),
}));
vi.mock("./judge-shared.js", () => ({ openJudgeLedger: vi.fn() }));
vi.mock("./review-run-io.js", () => ({ sessionReviewPorts: vi.fn() }));

const NOW = new Date("2026-12-10T12:00:00Z");
const LIGHT = {
  number: 7,
  title: "Light merge 7",
  url: "https://github.com/corekraft/kore/pull/7",
  mergedAt: "2026-12-09T00:00:00Z",
  body: "Safety pattern: no-behaviour-change\n",
  files: [{ path: "tools/harness/src/cli/some.ts" }],
};
const NOT_LIGHT = {
  ...LIGHT,
  number: 8,
  body: "Safety pattern: dark-launched\n",
};
function stdoutFor(subcommand: string | undefined): string {
  const answers: Record<string, string> = {
    list: JSON.stringify([LIGHT, NOT_LIGHT]),
    view: "abc123\n",
  };
  return answers[subcommand ?? ""] ?? "the diff\n";
}

let ledger: {
  list: ReturnType<typeof vi.fn>;
  record: ReturnType<typeof vi.fn>;
};
let runner: ReturnType<typeof vi.fn>;

function contextOf(): CommandContext {
  return {
    deps: {
      root: async () => "/repo",
      runner: { run: runner },
      clock: { now: () => NOW },
      fs: {},
    },
  } as unknown as CommandContext;
}

beforeEach(() => {
  vi.resetAllMocks();
  ledger = {
    list: vi.fn(async () => ({
      events: [{ label: "light-sample:7", findings: 2 }],
    })),
    record: vi.fn(async () => ({ ok: true })),
  };
  runner = vi.fn(async (_command: string, args: string[]) => ({
    code: 0,
    stderr: "",
    stdout: stdoutFor(args[1]),
  }));
  vi.mocked(openJudgeLedger).mockResolvedValue(ledger as never);
  vi.mocked(sessionReviewPorts).mockResolvedValue({} as ReviewPorts);
  vi.mocked(parseDeclaration).mockImplementation(
    (body: string) =>
      ({
        ok: true,
        pattern: body.includes("dark-launched")
          ? "dark-launched"
          : "no-behaviour-change",
      }) as never,
  );
  vi.mocked(classifyLightPath).mockImplementation((facts) => ({
    light: facts.pattern === "no-behaviour-change",
    reasons: [],
  }));
  vi.mocked(BranchReview).mockImplementation(function (
    ports: BranchReviewPorts,
  ) {
    return {
      run: async () => {
        await ports.record("abc123", 1);
        return { head: "abc123", verdict: "findings", findings: ["x | y"] };
      },
    };
  } as never);
});

describe("the sample's ports read and write the repository", () => {
  it("lists only the light merges and carries each recorded verdict", async () => {
    const ports = await samplePorts(contextOf());

    expect(await ports.merges()).toEqual([
      {
        pr: 7,
        title: "Light merge 7",
        url: "https://github.com/corekraft/kore/pull/7",
        mergedAt: new Date("2026-12-09T00:00:00Z"),
        ruleBreak: true,
      },
    ]);
  });

  it("records a review as one review.run event labelled with its merge", async () => {
    const ports = await samplePorts(contextOf());

    expect(await ports.review(7)).toEqual({
      ruleBreak: true,
      findings: ["x | y"],
    });
    expect(ledger.record).toHaveBeenCalledWith(
      expect.objectContaining({
        kind: "review.run",
        number: 7,
        label: "light-sample:7",
        findings: 1,
      }),
    );
  });

  it("reads the light-path flag from the local overlay", async () => {
    vi.mocked(readOverlay).mockResolvedValue({
      features: { "light-path": true },
    } as never);
    const ports = await samplePorts(contextOf());

    expect(await ports.lightPathOn()).toBe(true);
    expect(readOverlay).toHaveBeenCalledWith({}, "/repo", "local");
  });

  it("refuses to file a break issue until it is built, and writes nothing", async () => {
    const ports = await samplePorts(contextOf());

    await expect(
      ports.fileIssue([], { sampled: 60, ruleBreaks: 3, limitPassed: true }),
    ).rejects.toThrow(
      "set `light-path` to false in `infra/environments/local/environment.yaml`",
    );
    expect(ledger.record).not.toHaveBeenCalled();
  });
});

describe("the sample's refusals and reruns", () => {
  it("refuses to turn the flag off through a pull request until it is built, and writes nothing", async () => {
    const ports = await samplePorts(contextOf());

    await expect(
      ports.turnOff("https://github.com/corekraft/kore/issues/1"),
    ).rejects.toThrow("infra/environments/local/environment.yaml");
    expect(ledger.record).not.toHaveBeenCalled();
  });

  it("refuses a listing that may be cut short, and counts no merge", async () => {
    runner.mockResolvedValueOnce({
      code: 0,
      stderr: "",
      stdout: JSON.stringify(Array.from({ length: 500 }, () => LIGHT)),
    });
    const ports = await samplePorts(contextOf());

    await expect(ports.merges()).rejects.toThrow("may be cut short");
  });

  it("finds the break issue already open, so a rerun reuses it", async () => {
    runner.mockResolvedValueOnce({
      code: 0,
      stderr: "",
      stdout: JSON.stringify([
        { url: "https://github.com/corekraft/kore/issues/1" },
      ]),
    });
    const ports = await samplePorts(contextOf());

    expect(await ports.openIssue()).toBe(
      "https://github.com/corekraft/kore/issues/1",
    );
  });

  it("reports no flag-off pull request while none is open", async () => {
    runner.mockResolvedValueOnce({ code: 0, stderr: "", stdout: "[]" });
    const ports = await samplePorts(contextOf());

    expect(await ports.openFlagOff()).toBeUndefined();
  });
});
