import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DecisionError,
  postBrief,
  type BriefPorts,
  type PostedBrief,
} from "../decision/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { postCommands } from "./decision-post-commands.js";
import { openLedger } from "./ledger-commands.js";

// The command is the unit: postBrief is mocked, so each test asserts what the command hands it
// (its ports and the stdin body), what the ports do with gh and the ledger, and the exit codes.

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  postBrief: vi.fn(),
  decisionResearchFirstOn: vi.fn(() => Promise.resolve(false)),
}));
vi.mock("./ledger-commands.js");

const ROOT = "/repo";
const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "decide-2251",
  KORE_MODEL: "claude-haiku-5-5",
};
const ISSUE_URL = "https://github.com/corekraft/kore/issues/2600";
const BRIEF = "the brief text read from stdin";
const POSTED: PostedBrief = {
  number: 2600,
  url: ISSUE_URL,
  category: "architecture",
  title: "Decision: Which store holds the backups?",
};
const FILED = {
  title: "Decision: Which store holds the backups?",
  body: "the rendered body",
  label: "shape:decision",
};

/** A runner whose gh calls succeed with the issue URL, unless a reply is given. */
function runnerReplying(
  reply: { code: number; stdout: string; stderr: string } = {
    code: 0,
    stdout: `${ISSUE_URL}\n`,
    stderr: "",
  },
) {
  return vi.fn(() => Promise.resolve(reply));
}

function context(
  {
    env = ENV,
    stdin = BRIEF,
    run = runnerReplying(),
  }: {
    env?: Record<string, string | undefined>;
    stdin?: string;
    run?: ReturnType<typeof runnerReplying>;
  } = {},
  json = false,
  operand: string | null = "brief",
) {
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run },
    clock: {
      now: vi.fn(() => new Date("2026-11-29T10:00:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs: {},
    stdin: vi.fn(() => Promise.resolve(stdin)),
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env,
  };
  return {
    ctx: contextWith(deps, {}, json, operand ?? undefined),
    deps,
    run,
  };
}

/** The ports the command handed to postBrief. */
function portsOf(): BriefPorts {
  const call = vi.mocked(postBrief).mock.calls[0];
  if (call === undefined) {
    throw new Error("postBrief was not called, so there are no ports to read");
  }
  return call[0];
}

const post = () => postCommands["post"];

beforeEach(() => {
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(postBrief).mockResolvedValue(POSTED);
});

describe("decision post brief: the operand", () => {
  it("refuses a missing operand with the usage line and exit 2, with no gh call", async () => {
    const { ctx, deps, run } = context({}, false, null);

    expect(await post()?.run(ctx)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("harness decision post brief"),
    );
    expect(postBrief).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses an operand it does not know, with exit 2, and posts nothing", async () => {
    const { ctx, deps, run } = context({}, false, "approve");

    expect(await post()?.run(ctx)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("decision post takes one operand"),
    );
    expect(postBrief).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("names brief, verdict and reading in the usage line, so the reading operand is discoverable", async () => {
    const { ctx, deps } = context({}, false, "approve");

    expect(await post()?.run(ctx)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("brief, verdict or reading"),
    );
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("harness decision post reading --issue <n>"),
    );
  });
});

describe("decision post brief: what it hands postBrief", () => {
  it("passes the stdin body and ports, with the spawn environment, to postBrief", async () => {
    const { ctx, deps } = context();

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdin).toHaveBeenCalled();
    expect(postBrief).toHaveBeenCalledWith(
      { env: ENV, file: expect.any(Function), record: expect.any(Function) },
      BRIEF,
      { researchFirst: false },
    );
  });
});

describe("decision post brief: the file port", () => {
  it("files through gh with the title, the label and the body on stdin, from the repository root", async () => {
    const { ctx, run } = context();
    await post()?.run(ctx);

    await portsOf().file(FILED);

    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "create",
        "--title",
        "Decision: Which store holds the backups?",
        "--label",
        "shape:decision",
        "--body-file",
        "-",
      ],
      { cwd: ROOT, input: "the rendered body" },
    );
  });

  it("returns the number and URL gh printed", async () => {
    const { ctx } = context();
    await post()?.run(ctx);

    expect(await portsOf().file(FILED)).toEqual({
      number: 2600,
      url: ISSUE_URL,
    });
  });

  it("refuses, naming gh's reason and the label, when the issue cannot be created", async () => {
    const run = runnerReplying({
      code: 1,
      stdout: "",
      stderr: "HTTP 403: label shape:decision not found",
    });
    const { ctx } = context({ run });
    await post()?.run(ctx);

    await expect(portsOf().file(FILED)).rejects.toThrow(
      /gh issue create failed[\s\S]*HTTP 403[\s\S]*shape:decision/,
    );
  });

  it("refuses, naming what gh printed, when its output is not an issue URL", async () => {
    const run = runnerReplying({ code: 0, stdout: "created\n", stderr: "" });
    const { ctx } = context({ run });
    await post()?.run(ctx);

    await expect(portsOf().file(FILED)).rejects.toThrow(
      /printed "created", not an issue URL/,
    );
  });
});

describe("decision post brief: the record port", () => {
  it("records decision.brief-posted through the ledger, with the issue, its category and the writer", async () => {
    const { ledger, write } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValueOnce({ ledger });
    const { ctx } = context();
    await post()?.run(ctx);

    expect(
      await portsOf().record({
        number: 2600,
        label: "architecture",
        role: "researcher",
        session: "decide-2251",
        writerModel: "claude-haiku-5-5",
      }),
    ).toEqual({ ok: true });

    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "claude",
        kind: "decision.brief-posted",
        occurredAt: "2026-11-29T10:00:00.000Z",
        number: 2600,
        label: "architecture",
        role: "researcher",
        session: "decide-2251",
        writerModel: "claude-haiku-5-5",
      }),
    );
  });

  it("returns the ledger's refusal, so postBrief can say the brief was not recorded", async () => {
    const { ledger } = fakeLedger([], {
      ok: false,
      field: "number",
      message: "the ledger is full.",
    });
    vi.mocked(openLedger).mockResolvedValueOnce({ ledger });
    const { ctx } = context();
    await post()?.run(ctx);

    expect(
      await portsOf().record({
        number: 2600,
        label: "architecture",
        role: "researcher",
        session: "decide-2251",
        writerModel: "claude-haiku-5-5",
      }),
    ).toEqual({ ok: false, message: "the ledger is full." });
  });
});

describe("decision post brief: output and exit codes on success", () => {
  it("prints the filed issue's number and URL, with exit 0", async () => {
    const { ctx, deps } = context();

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(
      `Filed brief issue #2600: ${ISSUE_URL}\n`,
    );
  });

  it("prints the new issue as one object under --json, with exit 0", async () => {
    const { ctx, deps } = context({}, true);

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ number: 2600, url: ISSUE_URL })}\n`,
    );
  });
});

describe("decision post brief: refusals and exit codes", () => {
  it("prints postBrief's refusal and exits 1, with nothing printed to stdout", async () => {
    vi.mocked(postBrief).mockRejectedValueOnce(
      new DecisionError("The brief is incomplete, so nothing is filed."),
    );
    const { ctx, deps } = context();

    expect(await post()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      "The brief is incomplete, so nothing is filed.\n",
    );
    expect(deps.stdout).not.toHaveBeenCalled();
  });

  it("prints the refusal as one JSON object first under --json, and exits 1", async () => {
    vi.mocked(postBrief).mockRejectedValueOnce(
      new DecisionError("KORE_MODEL is not set."),
    );
    const { ctx, deps } = context({}, true);

    expect(await post()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      `${JSON.stringify({ error: "KORE_MODEL is not set." })}\nKORE_MODEL is not set.\n`,
    );
  });

  it("passes gh's reason through postBrief when the issue cannot be created, with exit 1", async () => {
    const run = runnerReplying({
      code: 1,
      stdout: "",
      stderr: "HTTP 403: label shape:decision not found",
    });
    vi.mocked(postBrief).mockImplementationOnce(async (ports) => {
      await ports.file(FILED);
      return POSTED;
    });
    const { ctx, deps } = context({ run });

    expect(await post()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringMatching(/gh issue create failed[\s\S]*HTTP 403/),
    );
  });

  it("refuses with the ledger's error and exit 1 before postBrief, so a missing ledger files nothing", async () => {
    vi.mocked(openLedger).mockResolvedValueOnce({
      error: "no ledger under this checkout.",
    });
    const { ctx, deps, run } = context();

    expect(await post()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      "no ledger under this checkout.\n",
    );
    expect(postBrief).not.toHaveBeenCalled();
    expect(run).not.toHaveBeenCalled();
  });

  it("rethrows an error that is not an expected refusal", async () => {
    vi.mocked(postBrief).mockRejectedValueOnce(new Error("unexpected"));
    const { ctx } = context();

    await expect(post()?.run(ctx)).rejects.toThrow("unexpected");
  });
});
