import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import {
  decisionTwoWayCheckOn,
  postVerdict,
  recordVerdictRoute,
} from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { postCommands } from "./decision-post-commands.js";
import { openLedger } from "./ledger-commands.js";

// `decision post verdict` with decision-two-way-check (#2254). Off, the command posts as main does: it makes no
// route check, reads no comment on the issue and records no decision.route-checked. On, it checks the route once
// the verdict is on record. postVerdict and recordVerdictRoute are mocked, so each test asserts what the command
// hands them and whether gh is read for the comments.

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  postVerdict: vi.fn(),
  recordVerdictRoute: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  numberedIssue: vi.fn(),
}));
vi.mock("./ledger-commands.js");

const ROOT = "/repo";
const ENV = {
  KORE_ROLE: "challenger",
  KORE_AGENT: "challenge-2254",
  KORE_MODEL: "claude-haiku-5-5",
};
const VERDICT_URL =
  "https://github.com/corekraft/kore/issues/2241#issuecomment-9";
const DIGEST = "d".repeat(64);
const POSTED = {
  number: 2241,
  url: VERDICT_URL,
  door: "two-way" as const,
  escalates: false,
  outsideProduct: false,
  reused: false,
  session: "challenge-2254",
  digest: DIGEST,
};

/** A runner whose gh calls answer with a verdict URL, as `gh issue comment` prints it. */
function runnerReplying() {
  return vi.fn((_command: string, _args: readonly string[], _options: object) =>
    Promise.resolve({ code: 0, stdout: `${VERDICT_URL}\n`, stderr: "" }),
  );
}

/** The verdict command's context, with its filesystem, runner and output captured. */
function contextFor(run: ReturnType<typeof runnerReplying>) {
  const fs = { marker: "the checkout's filesystem" };
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run },
    clock: {
      now: vi.fn(() => new Date("2026-11-30T10:00:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs,
    stdin: vi.fn(() => Promise.resolve("the verdict read from stdin")),
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: ENV,
  };
  const ctx = contextWith(deps, { issue: "2241" }, false, "verdict");
  return { ctx, deps, fs };
}

/** Whether gh was asked for the issue's comments, the read the route check makes. */
function readComments(run: ReturnType<typeof runnerReplying>): boolean {
  return run.mock.calls.some(([, args]) => args.includes("comments"));
}

const post = () => postCommands["post"];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(numberedIssue).mockResolvedValue({
    number: "2241",
    repo: "corekraft/kore",
  });
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(postVerdict).mockResolvedValue(POSTED);
  vi.mocked(recordVerdictRoute).mockResolvedValue(undefined);
});

describe("decision post verdict with decision-two-way-check off: main's post", () => {
  it("reads the flag from the checkout's filesystem, at the checkout's root", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    const { ctx, fs } = contextFor(runnerReplying());

    await post()?.run(ctx);

    expect(decisionTwoWayCheckOn).toHaveBeenCalledWith(fs, ROOT);
  });

  it("posts with twoWayCheck false, and prints main's line with exit 0", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    const { ctx, deps } = contextFor(runnerReplying());

    expect(await post()?.run(ctx)).toBe(0);

    expect(postVerdict).toHaveBeenCalledWith(
      expect.any(Object),
      "the verdict read from stdin",
      { issue: 2241, outsideProduct: false, twoWayCheck: false },
    );
    expect(deps.stdout).toHaveBeenCalledWith(
      `Posted verdict on brief #2241: ${VERDICT_URL}\n`,
    );
  });

  it("makes no route check: recordVerdictRoute is not called, and gh is not asked for the comments", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    const run = runnerReplying();
    const { ctx } = contextFor(run);

    await post()?.run(ctx);

    expect(recordVerdictRoute).not.toHaveBeenCalled();
    expect(readComments(run)).toBe(false);
  });
});

describe("decision post verdict with decision-two-way-check on: the route is checked", () => {
  beforeEach(() => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(true);
  });

  it("posts with twoWayCheck true", async () => {
    const { ctx } = contextFor(runnerReplying());

    expect(await post()?.run(ctx)).toBe(0);

    expect(postVerdict).toHaveBeenCalledWith(
      expect.any(Object),
      "the verdict read from stdin",
      { issue: 2241, outsideProduct: false, twoWayCheck: true },
    );
  });

  it("checks the route once the verdict has posted, for the verdict it posted", async () => {
    const { ctx } = contextFor(runnerReplying());

    await post()?.run(ctx);

    expect(recordVerdictRoute).toHaveBeenCalledWith(expect.any(Object), {
      issue: 2241,
      url: VERDICT_URL,
      door: "two-way",
      session: "challenge-2254",
      digest: DIGEST,
    });
    expect(
      vi.mocked(recordVerdictRoute).mock.invocationCallOrder[0],
    ).toBeGreaterThan(vi.mocked(postVerdict).mock.invocationCallOrder[0] ?? 0);
  });
});

describe("decision post verdict: a flag that cannot be read posts nothing", () => {
  it("refuses with exit 1 and the flag's message when the overlay is malformed, with nothing posted", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockRejectedValue(
      new FlagError("the local overlay is not valid JSON."),
    );
    const run = runnerReplying();
    const { ctx, deps } = contextFor(run);

    expect(await post()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      "the local overlay is not valid JSON.\n",
    );
    expect(postVerdict).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });
});
