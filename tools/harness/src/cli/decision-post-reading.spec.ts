import { beforeEach, describe, expect, it, vi } from "vitest";
import { DecisionError, postReading } from "../decision/index.js";
import { numberedIssue } from "../idea/index.js";
import type { ReadingPorts } from "../decision/index.js";
import type { Command } from "../runtime/index.js";
import { contextWith } from "./command-support.js";
import { postReadingCommands } from "./decision-post-reading.js";

// `decision post-reading` is the unit with postReading mocked: each test asserts what the command hands
// postReading (its ports and the stdin text), what its comment port does with gh, the output, and the exit codes.

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  postReading: vi.fn(),
}));
vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  numberedIssue: vi.fn(),
}));

const ROOT = "/repo";
const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "reader-2259",
  KORE_MODEL: "claude-haiku-5-5",
};
const TEXT = "the reading read from stdin";
const URL = "https://github.com/corekraft/kore/issues/2259#issuecomment-7";

/** A command context for the reading, with the flags and stdin the test gives and a runner that answers with the reply. */
function context({
  stdin = TEXT,
  run = vi.fn(() =>
    Promise.resolve({ code: 0, stdout: `${URL}\n`, stderr: "" }),
  ),
  options = { issue: "2259" },
  json = false,
}: {
  stdin?: string;
  run?: ReturnType<typeof vi.fn>;
  options?: Record<string, string | boolean>;
  json?: boolean;
} = {}) {
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run },
    stdin: vi.fn(() => Promise.resolve(stdin)),
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: ENV,
  };
  return { ctx: contextWith(deps, options, json), deps, run };
}

const command: Command = postReadingCommands["post-reading"] as Command;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(numberedIssue).mockResolvedValue({
    number: "2259",
    repo: "corekraft/kore",
  } as never);
  vi.mocked(postReading).mockResolvedValue({ url: URL });
});

describe("decision post-reading posts the reading", () => {
  it("posts the stdin reading through postReading and prints one line with the URL", async () => {
    const { ctx, deps } = context();
    const code = await command.run(ctx);
    expect(code).toBe(0);
    expect(postReading).toHaveBeenCalledWith(expect.any(Object), TEXT);
    expect(deps.stdout).toHaveBeenCalledWith(
      `Posted reading on issue #2259: ${URL}\n`,
    );
  });

  it("posts the reading as a comment on the issue it names, with the body on stdin", async () => {
    const { ctx, run } = context();
    vi.mocked(postReading).mockImplementation(async (ports: ReadingPorts) => {
      await ports.comment(TEXT);
      return { url: URL };
    });
    await command.run(ctx);
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "comment",
        "2259",
        "--repo",
        "corekraft/kore",
        "--body-file",
        "-",
      ],
      { cwd: ROOT, input: TEXT },
    );
  });

  it("prints the number and URL as one object under --json", async () => {
    const { ctx, deps } = context({ json: true });
    await command.run({ ...ctx, json: true });
    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ number: 2259, url: URL })}\n`,
    );
  });
});

describe("decision post-reading refuses", () => {
  it("refuses a missing --issue with exit 2 and nothing posted", async () => {
    const { ctx, deps } = context({ options: {} });
    const code = await command.run(ctx);
    expect(code).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      "decision post-reading needs --issue <number>: the decision's issue, such as --issue 2259, with the reading on stdin.\n",
    );
    expect(postReading).not.toHaveBeenCalled();
  });

  it("refuses an --issue that is not a number with exit 2 and nothing posted", async () => {
    const { ctx, deps } = context({ options: { issue: "2259a" } });
    const code = await command.run(ctx);
    expect(code).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      '--issue "2259a" is not an issue number: give the number alone, such as 2259.\n',
    );
    expect(postReading).not.toHaveBeenCalled();
  });

  it("refuses with exit 1 and the refusal's message when postReading refuses, printing nothing", async () => {
    vi.mocked(postReading).mockRejectedValue(
      new DecisionError(
        "KORE_ROLE is not set, so the reading cannot name the session that wrote it.",
      ),
    );
    const { ctx, deps } = context();
    const code = await command.run(ctx);
    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "KORE_ROLE is not set, so the reading cannot name the session that wrote it.\n",
    );
    expect(deps.stdout).not.toHaveBeenCalled();
  });

  it("names the issue and the fix, with exit 1, when gh fails to post the comment", async () => {
    const { ctx, deps } = context({
      run: vi.fn(() =>
        Promise.resolve({ code: 1, stdout: "", stderr: "no access\n" }),
      ),
    });
    vi.mocked(postReading).mockImplementation(async (ports: ReadingPorts) => {
      await ports.comment(TEXT);
      return { url: URL };
    });
    const code = await command.run(ctx);
    expect(code).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "gh issue comment failed for issue #2259: no access. Check `gh auth status`, then rerun the same command.\n",
    );
    expect(deps.stdout).not.toHaveBeenCalled();
  });
});
