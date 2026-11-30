// `plan resume write|read --issue <n>` as its own unit: it checks the operand and the issue, hands the write or the read to the
// plan's resume functions through the gh ports, and prints what they found. The issue resolver, the gh ports and the plan's
// resume functions are faked (ADR 0098), so this spec asserts the command's own checks and output only; the gh calls are in
// plan-resume-gh.spec.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { IdeaError, numberedIssue } from "../idea/index.js";
import {
  ResumeError,
  readResume,
  spawnEnvError,
  writeResume,
  type ResumePorts,
} from "../plan/index.js";
import { CommandError } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { resumePortsOf } from "./plan-resume-gh.js";
import { resumeCommand } from "./plan-resume.js";

vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  numberedIssue: vi.fn(),
}));
vi.mock("../plan/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../plan/index.js")>()),
  readResume: vi.fn(),
  writeResume: vi.fn(),
  spawnEnvError: vi.fn(),
}));
vi.mock("./plan-resume-gh.js", () => ({
  resumePortsOf: vi.fn(),
}));

const ROOT = "/repo";
const REPO = "corekraft/kore";
const MAIN = "1".repeat(40);
const MOVED = "2".repeat(40);
const URL_POSTED =
  "https://github.com/corekraft/kore/issues/2231#issuecomment-5";
/** The gh ports the command hands to the plan; the plan's functions are mocked, so each port is a stub that is never called. */
const PORTS: ResumePorts = {
  env: {},
  comments: vi.fn(),
  main: vi.fn(),
  post: vi.fn(),
  update: vi.fn(),
};

/** A command run with the given operand and flags, its stdin, and its output captured. */
function runWith(
  operand: string | undefined,
  options: Record<string, string | boolean> = { issue: "2231" },
  stdin = "the state",
  json = false,
  env: Record<string, string> = { KORE_ROLE: "writer", KORE_AGENT: "fix-x" },
) {
  const out: string[] = [];
  const runner = { run: vi.fn() };
  const readStdin = vi.fn(() => Promise.resolve(stdin));
  const context = contextWith(
    {
      root: vi.fn(() => Promise.resolve(ROOT)),
      runner,
      env,
      stdin: readStdin,
      stdout: (text: string) => out.push(text),
      stderr: vi.fn(),
    },
    options,
    json,
    operand,
  );
  return {
    run: () => resumeCommand.run(context),
    out: () => out.join(""),
    runner,
    readStdin,
  };
}

beforeEach(() => {
  vi.mocked(numberedIssue).mockResolvedValue({ number: "2231", repo: REPO });
  vi.mocked(resumePortsOf).mockReturnValue(PORTS);
  // The spawn check passes unless a test says the environment is missing.
  vi.mocked(spawnEnvError).mockReturnValue(undefined);
});

describe("plan resume write", () => {
  it("writes the Resume comment from the stdin state, and reports where it went and the main it checked", async () => {
    vi.mocked(writeResume).mockResolvedValue({
      action: "created",
      url: URL_POSTED,
      main: MAIN,
    });
    const { run, out } = runWith("write");

    await expect(run()).resolves.toBe(0);

    expect(writeResume).toHaveBeenCalledWith(PORTS, "the state");
    expect(out()).toBe(
      `Wrote the Resume comment on #2231 (created): ${URL_POSTED}. It is checked against main ${MAIN}.\n`,
    );
  });

  it("prints the write as one JSON object under --json, with the issue as a number", async () => {
    vi.mocked(writeResume).mockResolvedValue({
      action: "updated",
      url: URL_POSTED,
      main: MAIN,
    });
    const { run, out } = runWith("write", { issue: "2231" }, "the state", true);

    await run();

    expect(out()).toBe(
      `${JSON.stringify({ issue: 2231, action: "updated", url: URL_POSTED, main: MAIN })}\n`,
    );
  });

  it("refuses a write the plan refuses, with the plan's message, and writes nothing else", async () => {
    vi.mocked(writeResume).mockRejectedValue(
      new ResumeError("KORE_ROLE and KORE_AGENT are not both set."),
    );
    const { run, runner } = runWith("write");

    await expect(run()).rejects.toThrow(
      new CommandError("KORE_ROLE and KORE_AGENT are not both set."),
    );
    expect(runner.run).not.toHaveBeenCalled();
  });
  it("refuses a write with no spawn environment before it reads stdin, and calls no gh port", async () => {
    vi.mocked(spawnEnvError).mockReturnValueOnce(
      "KORE_ROLE and KORE_AGENT are not both set, so the Resume comment's sender line cannot name the session. Run plan resume write from a session that `harness session spawn` started, which sets both, then rerun.",
    );
    const { run, readStdin, runner } = runWith(
      "write",
      { issue: "2231" },
      "the state",
      false,
      {},
    );

    await expect(run()).rejects.toThrow(
      new CommandError(
        "KORE_ROLE and KORE_AGENT are not both set, so the Resume comment's sender line cannot name the session. Run plan resume write from a session that `harness session spawn` started, which sets both, then rerun.",
      ),
    );
    expect(readStdin).not.toHaveBeenCalled();
    expect(runner.run).not.toHaveBeenCalled();
    expect(writeResume).not.toHaveBeenCalled();
  });
});

describe("plan resume read", () => {
  it("reads the Resume comment and never calls the write", async () => {
    vi.mocked(readResume).mockResolvedValue(undefined);
    const { run } = runWith("read");

    await run();

    expect(readResume).toHaveBeenCalledTimes(1);
    expect(writeResume).not.toHaveBeenCalled();
  });

  it("says so and exits 0 when the issue has no Resume comment", async () => {
    vi.mocked(readResume).mockResolvedValue(undefined);
    const { run, out } = runWith("read");

    await expect(run()).resolves.toBe(0);

    expect(out()).toBe(
      "No Resume comment on #2231, so there is no resume state to read.\n",
    );
  });

  it("prints a current state with the sender that wrote it and the state under it", async () => {
    vi.mocked(readResume).mockResolvedValue({
      resume: {
        id: 77,
        sender: {
          command: "plan resume write",
          session: { role: "writer", name: "fix-x" },
        },
        checkedAgainst: MAIN,
        state: "the state",
      },
      main: MAIN,
      recheck: false,
    });
    const { run, out } = runWith("read");

    await run();

    expect(out()).toBe(
      `Resume on #2231 is current: it was checked against main ${MAIN}, which is where main is now.\nWritten by writer fix-x (plan resume write).\n\nthe state\n`,
    );
  });
});

describe("plan resume read, stale check and JSON", () => {
  it("reports a re-check needed when main has moved on, naming both commits", async () => {
    vi.mocked(readResume).mockResolvedValue({
      resume: { id: 77, checkedAgainst: MAIN, state: "the state" },
      main: MOVED,
      recheck: true,
    });
    const { run, out } = runWith("read");

    await run();

    expect(out()).toBe(
      `Re-check needed: Resume on #2231 was checked against main ${MAIN}, but main is now ${MOVED}. Re-check the state against main before acting on it.\n\nthe state\n`,
    );
  });

  it("names the main session as the writer when the sender line names no session", async () => {
    vi.mocked(readResume).mockResolvedValue({
      resume: {
        id: 77,
        sender: { command: "plan resume write" },
        checkedAgainst: MAIN,
        state: "the state",
      },
      main: MAIN,
      recheck: false,
    });
    const { run, out } = runWith("read");

    await run();

    expect(out()).toContain(
      "Written by the main session (plan resume write).\n",
    );
  });

  it("prints the read under --json, with recheck and the state", async () => {
    vi.mocked(readResume).mockResolvedValue({
      resume: { id: 77, checkedAgainst: MAIN, state: "the state" },
      main: MOVED,
      recheck: true,
    });
    const { run, out } = runWith("read", { issue: "2231" }, "", true);

    await run();

    expect(out()).toBe(
      `${JSON.stringify({ issue: 2231, found: true, checkedAgainst: MAIN, main: MOVED, recheck: true, state: "the state" })}\n`,
    );
  });

  it("prints a missing Resume comment as found false under --json", async () => {
    vi.mocked(readResume).mockResolvedValue(undefined);
    const { run, out } = runWith("read", { issue: "2231" }, "", true);

    await run();

    expect(out()).toBe(`${JSON.stringify({ issue: 2231, found: false })}\n`);
  });
});

describe("plan resume refusals", () => {
  it("refuses a missing operand, naming write and read and the usage", async () => {
    const { run } = runWith(undefined);

    await expect(run()).rejects.toThrow(
      new CommandError(
        "plan resume needs write or read as its operand, such as `harness plan resume write --issue <n>`.",
      ),
    );
  });

  it("refuses an operand that is neither write nor read, and writes nothing", async () => {
    const { run } = runWith("save");

    await expect(run()).rejects.toThrow(
      new CommandError(
        'plan resume needs write or read as its operand, not "save", such as `harness plan resume write --issue <n>`.',
      ),
    );
    expect(writeResume).not.toHaveBeenCalled();
  });

  it("refuses a write or read with no --issue, naming the flag", async () => {
    const { run } = runWith("read", {});

    await expect(run()).rejects.toThrow(
      new CommandError(
        "plan resume read needs --issue <number>: the issue whose Resume comment it is, such as --issue 2231.",
      ),
    );
  });

  it("refuses an issue the resolver cannot read, with the resolver's message", async () => {
    vi.mocked(numberedIssue).mockRejectedValueOnce(
      new IdeaError('"x" is not an issue number or link'),
    );
    const { run } = runWith("read", { issue: "x" });

    await expect(run()).rejects.toThrow(
      new CommandError('"x" is not an issue number or link'),
    );
  });
});
