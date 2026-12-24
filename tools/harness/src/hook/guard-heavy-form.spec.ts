import { beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import {
  launchAt,
  openExpansionRefusal,
  heavyRunJudged,
  heavyRunTail,
  joinWords,
  formRefusal,
  wrapperRefusal,
} from "../heavy/index.js";
import { shellOutsideBodies } from "./guard-heredoc.js";
import { substituted } from "./guard-role-merge.js";
import { withoutDataHeredocs } from "./guard-role-heredoc.js";
import { scriptOf, splitOpenSegments } from "./guard-shell.js";
import { heavyRunFindings } from "./guard-heavy-form.js";
import type { GuardContext, Verdict } from "./guard-verdict.js";

vi.mock("../heavy/index.js", () => ({
  launchAt: vi.fn(),
  heavyRunTail: vi.fn(),
  heavyRunJudged: vi.fn(),
  wrapperRefusal: vi.fn(),
  openExpansionRefusal: vi.fn(),
  joinWords: vi.fn(),
  formRefusal: vi.fn(),
}));
vi.mock("./guard-heredoc.js", () => ({
  shellOutsideBodies: vi.fn(),
}));
vi.mock("./guard-role-merge.js", () => ({
  substituted: vi.fn(),
}));
vi.mock("./guard-role-heredoc.js", () => ({
  withoutDataHeredocs: vi.fn(),
}));
vi.mock("./guard-shell.js", () => ({
  scriptOf: vi.fn(),
  splitOpenSegments: vi.fn(),
}));
vi.mock("./guard-verdict.js", () => ({
  block: (rule: string, message: string) => ({
    action: "block",
    rule,
    message,
  }),
}));

const ctx = {} as GuardContext;
const allow: Verdict = { action: "allow" };
type Judge = (command: string, ctx: GuardContext) => Promise<Verdict>;

const OPEN = /[$`*?[\]{}~]/;

function segmentsOf(command: string): string[][] {
  return command.split(" && ").map((segment) => segment.split(" "));
}

const SCRIPT = /(^|\/)harness(\.mjs|\.sh)?$/;
const ASSIGNED = /^[A-Za-z_]\w*=/;

function launchOf(segment: readonly string[]): number | undefined {
  const at = segment.indexOf("heavy-run") - 2;
  if (at < 0 || !SCRIPT.test(segment[at] ?? "")) {
    return undefined;
  }
  if (segment[at + 1] !== "harness") {
    return undefined;
  }
  return segment
    .slice(0, at)
    .every((word) => ASSIGNED.test(word) || word === "node")
    ? at
    : undefined;
}

function setUp(): Mock<Judge> {
  vi.clearAllMocks();
  vi.mocked(heavyRunJudged).mockImplementation((segment) =>
    vi.mocked(heavyRunTail)(segment),
  );
  vi.mocked(shellOutsideBodies).mockImplementation((command) => command);
  vi.mocked(scriptOf).mockReturnValue(undefined);
  vi.mocked(substituted).mockReturnValue([]);
  vi.mocked(withoutDataHeredocs).mockImplementation((command) => command);
  vi.mocked(launchAt).mockImplementation(launchOf);
  vi.mocked(splitOpenSegments).mockImplementation((command) =>
    segmentsOf(command).map((words) => ({
      words,
      open: words.map((word) => OPEN.test(word)),
    })),
  );
  vi.mocked(joinWords).mockImplementation((words) => words.join(" "));
  vi.mocked(heavyRunTail).mockReturnValue(undefined);
  vi.mocked(wrapperRefusal).mockReturnValue(undefined);
  vi.mocked(formRefusal).mockReturnValue(undefined);
  vi.mocked(openExpansionRefusal).mockReturnValue(undefined);
  const judge = vi.fn<Judge>();
  judge.mockResolvedValue(allow);
  return judge;
}

describe("heavyRunFindings: a heavy run's form and its help", () => {
  let judge: Mock<Judge>;

  beforeEach(() => {
    judge = setUp();
  });

  it("reads the command without its data heredoc bodies", async () => {
    vi.mocked(withoutDataHeredocs).mockReturnValue("kept");

    await heavyRunFindings("original", ctx, judge);

    expect(shellOutsideBodies).toHaveBeenCalledWith("original");
    expect(withoutDataHeredocs).toHaveBeenCalledWith("original");
    expect(splitOpenSegments).toHaveBeenCalledWith("kept");
  });

  it("refuses a heavy run that has no command after its launch, with the form rule", async () => {
    vi.mocked(heavyRunTail).mockReturnValue(undefined);

    const found = await heavyRunFindings(
      "harness harness heavy-run",
      ctx,
      judge,
    );

    expect(found).toEqual([
      expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
    ]);
    expect(judge).not.toHaveBeenCalled();
  });

  it("refuses a heavy run that has a separator and nothing after it, with the form rule", async () => {
    vi.mocked(heavyRunTail).mockReturnValue([]);

    const found = await heavyRunFindings(
      "harness harness heavy-run --",
      ctx,
      judge,
    );

    expect(found).toEqual([
      expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
    ]);
  });

  it("allows the help request of a heavy run, which names no command", async () => {
    for (const help of [
      "harness harness heavy-run --help",
      "harness harness heavy-run -h",
      "harness help harness heavy-run",
    ]) {
      expect(await heavyRunFindings(help, ctx, judge)).toEqual([]);
    }
  });

  it("allows a line that names no heavy run", async () => {
    expect(await heavyRunFindings("ls -la", ctx, judge)).toEqual([]);
    expect(judge).not.toHaveBeenCalled();
  });
});

describe("heavyRunFindings: a heavy run that a substitution holds", () => {
  let judge: Mock<Judge>;

  beforeEach(() => {
    judge = setUp();
  });

  it("judges the segments of a substitution that the substitution finder returns", async () => {
    vi.mocked(substituted).mockReturnValue([
      "harness harness heavy-run -- cp a b",
    ]);
    vi.mocked(heavyRunTail).mockImplementation((segment) => {
      const at = segment.indexOf("--");
      return segment.includes("heavy-run") && at >= 0
        ? segment.slice(at + 1)
        : undefined;
    });

    await heavyRunFindings(
      "echo $(harness harness heavy-run -- cp a b)",
      ctx,
      judge,
    );

    expect(substituted).toHaveBeenCalledWith(
      "echo $(harness harness heavy-run -- cp a b)",
    );
    expect(judge).toHaveBeenCalledWith("cp a b", ctx);
  });
});

describe("heavyRunFindings: the judge and the wrapper and expansion rules", () => {
  let judge: Mock<Judge>;

  beforeEach(() => {
    judge = setUp();
  });

  it("judges the command after the separator with the judge, and passes the judge's allowance", async () => {
    vi.mocked(heavyRunTail).mockReturnValue(["cp", "a", "b"]);

    const found = await heavyRunFindings(
      "harness harness heavy-run -- cp a b",
      ctx,
      judge,
    );

    expect(judge).toHaveBeenCalledWith("cp a b", ctx);
    expect(found).toEqual([]);
  });

  it("refuses a wrapper with the heavy-run rule, and keeps the judge's refusal beside it", async () => {
    vi.mocked(heavyRunTail).mockReturnValue(["bash", "-c", "rm x"]);
    vi.mocked(wrapperRefusal).mockReturnValue("the wrapper runs a program");
    const refusal: Verdict = {
      action: "block",
      rule: "role-worktree",
      message: "outside",
    };
    judge.mockResolvedValue(refusal);

    const found = await heavyRunFindings(
      "harness harness heavy-run -- bash -c 'rm x'",
      ctx,
      judge,
    );

    expect(found).toEqual([
      expect.objectContaining({
        action: "block",
        rule: "heavy-run",
        message: "the wrapper runs a program",
      }),
      refusal,
    ]);
  });

  it("refuses a shell expansion with the heavy-run rule, reading the expansion from the command after the separator", async () => {
    vi.mocked(heavyRunTail).mockReturnValue(["cp", "$HOME/a", "b"]);
    vi.mocked(openExpansionRefusal).mockReturnValue("the shell expands it");

    const found = await heavyRunFindings(
      "harness harness heavy-run -- cp $HOME/a b",
      ctx,
      judge,
    );

    expect(openExpansionRefusal).toHaveBeenCalledWith(
      ["cp", "$HOME/a", "b"],
      [false, true, false],
    );
    expect(found).toEqual([
      expect.objectContaining({ action: "block", rule: "heavy-run" }),
    ]);
  });

  it("judges each heavy run of one command on its own", async () => {
    vi.mocked(heavyRunTail)
      .mockReturnValueOnce(["cp", "a", "b"])
      .mockReturnValueOnce(["rm", "c"]);
    vi.mocked(heavyRunJudged)
      .mockReturnValueOnce(["cp", "a", "b"])
      .mockReturnValueOnce(["rm", "c"]);

    await heavyRunFindings(
      "harness harness heavy-run -- cp a b && harness harness heavy-run -- rm c",
      ctx,
      judge,
    );

    expect(judge.mock.calls.map((call) => call[0])).toEqual(["cp a b", "rm c"]);
  });
});

describe("heavyRunFindings: the launch is read at the command position", () => {
  let judge: Mock<Judge>;

  beforeEach(() => {
    judge = setUp();
  });

  it("refuses a line that names the launch words after another command, with the refusal it is given", async () => {
    vi.mocked(formRefusal).mockReturnValue("the refusal it is given");

    expect(
      await heavyRunFindings("echo harness harness heavy-run", ctx, judge),
    ).toEqual([
      expect.objectContaining({
        action: "block",
        rule: "heavy-run-form",
        message: "the refusal it is given",
      }),
    ]);
  });

  it("refuses a launch that follows an assignment", async () => {
    expect(
      await heavyRunFindings(
        "KORE_NOTE=1 harness harness heavy-run",
        ctx,
        judge,
      ),
    ).toEqual([
      expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
    ]);
  });

  it("refuses a launch through node", async () => {
    expect(
      await heavyRunFindings(
        "node skills/bin/harness.mjs harness heavy-run",
        ctx,
        judge,
      ),
    ).toEqual([
      expect.objectContaining({ action: "block", rule: "heavy-run-form" }),
    ]);
  });

  it("refuses a heavy run behind another program with the form rule, and does not judge its command", async () => {
    vi.mocked(formRefusal).mockReturnValue(
      "Start the heavy run itself, without another program in front.",
    );

    const found = await heavyRunFindings(
      "env -C .. harness harness heavy-run -- cp a b",
      ctx,
      judge,
    );

    expect(found).toEqual([
      expect.objectContaining({
        action: "block",
        rule: "heavy-run-form",
        message:
          "Start the heavy run itself, without another program in front.",
      }),
    ]);
    expect(judge).not.toHaveBeenCalled();
  });
});
