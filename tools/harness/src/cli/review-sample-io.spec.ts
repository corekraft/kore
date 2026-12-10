import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  BranchReview,
  classifyLightPath,
  JudgeError,
  parseDeclaration,
  type BranchReviewPorts,
  type ReviewPorts,
} from "../judge/index.js";
import { readOverlay } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { dayOf, readDayWindows } from "./decision-two-way-digest-windows.js";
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
vi.mock("./decision-two-way-digest-windows.js", () => ({
  dayOf: vi.fn(),
  readDayWindows: vi.fn(),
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

type WindowRead = (
  from: string,
  to: string,
) => Promise<{ entries: unknown[]; full: boolean } | string>;

async function readOneWindow(from: string, to: string, read: WindowRead) {
  const got = await read(from, to);
  return typeof got === "string" ? got : got.entries;
}

function stubReview(): void {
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
}

function windowReader() {
  const call = vi.mocked(readDayWindows).mock.calls[0];
  if (call === undefined) {
    throw new Error("The sample never asked the window reader for its days.");
  }
  return call[2];
}

function refuserOf() {
  const call = vi.mocked(readDayWindows).mock.calls[0];
  if (call === undefined) {
    throw new Error("The sample never asked the window reader for its days.");
  }
  return call[3];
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
  vi.mocked(dayOf).mockImplementation((ms: number) =>
    new Date(ms).toISOString().slice(0, 10),
  );
  vi.mocked(readDayWindows).mockImplementation(readOneWindow as never);
  stubReview();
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

  it("turns the flag off through the break filer, for the issue it is given", async () => {
    const ports = await samplePorts(contextOf());

    expect(await ports.turnOff(ISSUE)).toBe(PULL);
    expect(breakFiler.turnOff).toHaveBeenCalledWith(ISSUE);
  });
});

describe("the sample reads its window whole and refuses a window it cannot read", () => {
  it("reads the seven days up to today through the window reader", async () => {
    const ports = await samplePorts(contextOf());

    await ports.merges();

    expect(readDayWindows).toHaveBeenCalledWith(
      "2026-12-03",
      "2026-12-10",
      expect.any(Function),
      expect.any(Function),
    );
  });

  it("asks GitHub for the merges of each window by its date range, at the listing limit", async () => {
    const ports = await samplePorts(contextOf());
    await ports.merges();

    await windowReader()("2026-12-03", "2026-12-06");

    expect(runner).toHaveBeenLastCalledWith(
      "gh",
      expect.arrayContaining([
        "--search",
        "merged:2026-12-03..2026-12-06",
        "--limit",
        "500",
      ]),
      expect.anything(),
    );
  });

  it("marks a window full only when its listing fills the limit", async () => {
    const ports = await samplePorts(contextOf());
    await ports.merges();
    const read = windowReader();
    runner.mockResolvedValueOnce({
      code: 0,
      stderr: "",
      stdout: JSON.stringify(Array.from({ length: 500 }, () => LIGHT)),
    });

    expect(await read("2026-12-09", "2026-12-09")).toMatchObject({
      full: true,
    });
    expect(await read("2026-12-09", "2026-12-09")).toMatchObject({
      full: false,
    });
  });

  it("names the day and the count in the refusal for a day that alone fills the listing", async () => {
    const ports = await samplePorts(contextOf());
    await ports.merges();

    const refuse = refuserOf();

    expect(refuse?.("2026-12-09", 500)).toContain(
      "printed 500 merged pull requests on 2026-12-09",
    );
  });

  it("stops the sample with a judge error when the window reader refuses", async () => {
    vi.mocked(readDayWindows).mockResolvedValueOnce(
      "gh pr list printed 500 merged pull requests on 2026-12-09",
    );
    const ports = await samplePorts(contextOf());

    await expect(ports.merges()).rejects.toBeInstanceOf(JudgeError);
  });
});

describe("the sample's reruns", () => {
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
