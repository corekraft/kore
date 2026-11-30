import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DecisionError,
  postBrief,
  type BriefPorts,
  type PostedBrief,
} from "../decision/index.js";
import {
  briefOptionsOf,
  briefPorts,
  supersedesOf,
} from "./decision-post-brief.js";
import { postCommands } from "./decision-post-commands.js";
import { fail } from "./decision-post-fail.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { postOneVerdict } from "./decision-post-verdict.js";
import { openLedger } from "./ledger-commands.js";

// The command is the unit for the --supersedes flag, so every sibling it imports that has behaviour is mocked:
// the brief's ports and the flag's reader, the verdict and the reading, the print helper, the help record and
// the ledger. postBrief is mocked too, so each test asserts what the command hands each of them and what it refuses
// (ADR 0098). The ports and the flag's reader are tested directly in decision-post-brief.spec.ts.

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  postBrief: vi.fn(),
}));
vi.mock("./decision-post-brief.js", () => ({
  briefOptionsOf: vi.fn((_fs: unknown, _root: unknown, options: unknown) =>
    Promise.resolve(options),
  ),
  briefPorts: vi.fn(),
  supersedesOf: vi.fn(),
}));
vi.mock("./decision-post-fail.js", () => ({
  FAILED: 1,
  USAGE: 2,
  fail: vi.fn((_context: unknown, _message: string, code: number) => code),
}));
vi.mock("./decision-post-help.js", () => ({ postHelp: {} }));
vi.mock("./decision-post-reading.js", () => ({ postOneReading: vi.fn() }));
vi.mock("./decision-post-verdict.js", () => ({ postOneVerdict: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));

const ROOT = "/repo";
const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "decide-2777",
  KORE_MODEL: "claude-haiku-5-5",
};
const BRIEF = "the brief text read from stdin";
// The brief's ports are handed through, never called here, so each method is a bare spy.
const PORTS: BriefPorts = {
  env: ENV,
  file: vi.fn(),
  record: vi.fn(),
  issueLabels: vi.fn(),
  supersede: vi.fn(),
  filedWithTitle: vi.fn(),
  briefRecorded: vi.fn(),
};
const POSTED: PostedBrief = {
  number: 2600,
  url: "https://github.com/corekraft/kore/issues/2600",
  category: "architecture",
  title: "Decision: Which store holds the backups?",
};

function context(
  options: Record<string, string | boolean> = {},
  operand = "brief",
) {
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run: vi.fn() },
    clock: {
      now: vi.fn(() => new Date("2026-11-30T10:00:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs: {},
    stdin: vi.fn(() => Promise.resolve(BRIEF)),
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: ENV,
  };
  return { ctx: contextWith(deps, options, false, operand), deps };
}

const post = () => postCommands["post"];

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(briefPorts).mockReturnValue(PORTS);
  vi.mocked(supersedesOf).mockReturnValue({ options: {} });
  vi.mocked(postBrief).mockResolvedValue(POSTED);
});

describe("decision post brief: what the command hands postBrief", () => {
  it("hands postBrief the brief's ports, the stdin body and the options supersedesOf reads, with exit 0", async () => {
    const { ctx } = context();

    expect(await post()?.run(ctx)).toBe(0);

    expect(postBrief).toHaveBeenCalledWith(PORTS, BRIEF, {});
  });

  it("reads the --supersedes flag from the command's options, and hands postBrief the earlier decision it names", async () => {
    vi.mocked(supersedesOf).mockReturnValue({ options: { supersedes: 2189 } });
    const { ctx } = context({ supersedes: "2189" });

    expect(await post()?.run(ctx)).toBe(0);

    expect(supersedesOf).toHaveBeenCalledWith(
      expect.objectContaining({ supersedes: "2189" }),
    );
    expect(postBrief).toHaveBeenCalledWith(PORTS, BRIEF, { supersedes: 2189 });
  });
});

describe("decision post brief: refusals of --supersedes", () => {
  it("refuses --supersedes with decision-supersedes off: exit 1 with the flag's message, and nothing is filed (#2777)", async () => {
    const message =
      "--supersedes names the decision this brief replaces, but the decision-supersedes flag is off in the local overlay, so nothing is filed. Drop --supersedes, or have decision-supersedes activated with harness flag activate, then rerun the same command.";
    vi.mocked(supersedesOf).mockReturnValue({ options: { supersedes: 2189 } });
    vi.mocked(briefOptionsOf).mockRejectedValueOnce(new DecisionError(message));
    const { ctx } = context({ supersedes: "2189" });

    expect(await post()?.run(ctx)).toBe(1);

    expect(fail).toHaveBeenCalledWith(ctx, message, 1);
    expect(postBrief).not.toHaveBeenCalled();
  });

  it("prints the refusal supersedesOf gives, with exit 2, and files nothing", async () => {
    const message =
      '--supersedes "2189x" is not an issue number: give the earlier decision\'s number alone, such as --supersedes 2189.';
    vi.mocked(supersedesOf).mockReturnValue({ error: message });
    const { ctx } = context({ supersedes: "2189x" });

    expect(await post()?.run(ctx)).toBe(2);

    expect(fail).toHaveBeenCalledWith(ctx, message, 2);
    expect(postBrief).not.toHaveBeenCalled();
  });

  it("refuses --supersedes on a verdict, which names no superseded decision, with exit 2 and posts nothing", async () => {
    const { ctx } = context({ supersedes: "2189", issue: "2241" }, "verdict");

    expect(await post()?.run(ctx)).toBe(2);

    expect(fail).toHaveBeenCalledWith(
      ctx,
      expect.stringContaining("only decision post brief reads it"),
      2,
    );
    expect(postOneVerdict).not.toHaveBeenCalled();
    expect(postBrief).not.toHaveBeenCalled();
  });
});
