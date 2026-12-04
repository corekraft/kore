import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import {
  decisionBriefDedupeOn,
  decisionTwoWayCheckOn,
  DecisionError,
  postVerdict,
  recordVerdictRoute,
} from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { postCommands } from "./decision-post-commands.js";
import { routePorts } from "./decision-post-route.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  decisionBriefDedupeOn: vi.fn(() => Promise.resolve(false)),
  postVerdict: vi.fn(),
  recordVerdictRoute: vi.fn(),
  decisionTwoWayCheckOn: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  numberedIssue: vi.fn(),
}));
vi.mock("./decision-post-route.js", () => ({ routePorts: vi.fn() }));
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

function runnerReplying() {
  return vi.fn((_command: string, _args: readonly string[], _options: object) =>
    Promise.resolve({ code: 0, stdout: `${VERDICT_URL}\n`, stderr: "" }),
  );
}

function contextFor(run: ReturnType<typeof runnerReplying>, json = false) {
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
  const ctx = contextWith(deps, { issue: "2241" }, json, "verdict");
  return { ctx, deps, fs };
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
  vi.mocked(routePorts).mockReturnValue({
    comments: vi.fn(),
    recorded: vi.fn(),
    recordRoute: vi.fn(),
  });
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

  it("makes no route check: recordVerdictRoute is not called", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    const { ctx } = contextFor(runnerReplying());

    await post()?.run(ctx);

    expect(recordVerdictRoute).not.toHaveBeenCalled();
  });

  it("prints main's --json object, the number and URL with no reused field", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    const { ctx, deps } = contextFor(runnerReplying(), true);

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ number: 2241, url: VERDICT_URL })}\n`,
    );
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

describe("decision post verdict with decision-brief-dedupe off", () => {
  it("hands postVerdict no round cap", async () => {
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    const { ctx } = contextFor(runnerReplying());

    await post()?.run(ctx);

    expect(vi.mocked(postVerdict).mock.calls.at(-1)?.[2]).not.toHaveProperty(
      "capRound",
    );
  });
});

describe("decision post verdict with decision-brief-dedupe on", () => {
  it("hands postVerdict the ports that cap the challenger rounds", async () => {
    vi.mocked(decisionBriefDedupeOn).mockResolvedValueOnce(true);
    vi.mocked(decisionTwoWayCheckOn).mockResolvedValue(false);
    vi.mocked(postVerdict).mockRejectedValueOnce(
      new DecisionError("two rounds already"),
    );
    const { ctx } = contextFor(runnerReplying());

    expect(await post()?.run(ctx)).toBe(1);

    expect(vi.mocked(postVerdict).mock.calls.at(-1)?.[2]).toHaveProperty(
      "capRound",
    );
  });
});
