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
import { BreakFiler } from "./review-sample-break.js";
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
vi.mock("./review-sample-break.js", async (original) => ({
  ...(await original<typeof import("./review-sample-break.js")>()),
  BreakFiler: vi.fn(),
}));

const ISSUE = "https://github.com/corekraft/kore/issues/12";
const PULL = "https://github.com/corekraft/kore/pull/40";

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
let breakFiler: {
  fileIssue: ReturnType<typeof vi.fn>;
  turnOff: ReturnType<typeof vi.fn>;
};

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
  breakFiler = {
    fileIssue: vi.fn(async () => ISSUE),
    turnOff: vi.fn(async () => PULL),
  };
  vi.mocked(BreakFiler).mockImplementation(function () {
    return breakFiler;
  } as never);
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

  it("files the break issue through the break filer, and returns its URL", async () => {
    const ports = await samplePorts(contextOf());
    const measure = { sampled: 60, ruleBreaks: 3, limitPassed: true };

    expect(await ports.fileIssue([], measure)).toBe(ISSUE);
    expect(breakFiler.fileIssue).toHaveBeenCalledWith([], measure);
  });
});

describe("the sample's refusals and reruns", () => {
  it("turns the flag off through the break filer, for the issue it is given", async () => {
    const ports = await samplePorts(contextOf());

    expect(await ports.turnOff(ISSUE)).toBe(PULL);
    expect(breakFiler.turnOff).toHaveBeenCalledWith(ISSUE);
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
