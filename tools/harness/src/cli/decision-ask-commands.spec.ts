import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  askOwner,
  DecisionError,
  type Asked,
  type AskPorts,
} from "../decision/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { askCommands } from "./decision-ask-commands.js";
import { askPorts } from "./decision-ask-ports.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  askOwner: vi.fn(),
  decisionFlagOn: vi.fn(),
}));
vi.mock("./decision-ask-ports.js", () => ({ askPorts: vi.fn() }));
vi.mock("./ledger-commands.js");

const ROOT = "/repo";
const FLAGS = {
  idea: "8",
  category: "credentials",
  question: "Which token?",
  action: "Store it in the overlay.",
};
const ASKED: Asked = {
  idea: "0008",
  category: "credentials",
  issue: "https://github.com/corekraft/kore/issues/878",
  commentUrl: "https://github.com/corekraft/kore/issues/878#c2",
  signal: "reserved-category",
};
const ASKED_ISSUE: Asked = {
  category: "credentials",
  issue: "https://github.com/corekraft/kore/issues/2054",
  commentUrl: "https://github.com/corekraft/kore/issues/2054#c1",
  signal: "reserved-category",
};
const PORTS = { sentinel: "ports" } as unknown as AskPorts;

function fakeDeps() {
  return {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: {
      run: vi.fn(() => Promise.resolve({ code: 0, stdout: "u", stderr: "" })),
    },
    clock: {
      now: vi.fn(() => new Date("2026-11-17T10:00:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs: { readFile: vi.fn<(path: string) => Promise<string>>() },
    cwd: "/work",
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: {},
  };
}

function missing(path: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`ENOENT: ${path}`), { code: "ENOENT" });
}

function context(options: Record<string, string | boolean>, json = false) {
  const deps = fakeDeps();
  return { ctx: contextWith(deps, options, json), deps };
}

const ask = askCommands["ask"];

beforeEach(() => {
  vi.mocked(askOwner).mockResolvedValue(ASKED);
  vi.mocked(askPorts).mockReturnValue(PORTS);
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
});

describe("decision ask", () => {
  it("asks the owner from the flags and says where the question was posted", async () => {
    const { ctx, deps } = context(FLAGS);

    expect(await ask?.run(ctx)).toBe(0);

    expect(askOwner).toHaveBeenCalledWith(PORTS, {
      idea: "8",
      category: "credentials",
      question: "Which token?",
      action: "Store it in the overlay.",
    });
    expect(deps.stdout).toHaveBeenCalledWith(
      "Asked the owner about idea 0008: https://github.com/corekraft/kore/issues/878#c2\n",
    );
  });

  it("hands askOwner the ports askPorts builds from the context, the checkout root and the opened ledger", async () => {
    const fake = fakeLedger();
    vi.mocked(openLedger).mockResolvedValue({ ledger: fake.ledger });
    const { ctx } = context(FLAGS);

    await ask?.run(ctx);

    expect(askPorts).toHaveBeenCalledWith(ctx, ROOT, fake.ledger);
    expect(askOwner).toHaveBeenCalledWith(PORTS, expect.anything());
  });

  it("prints the asked question as one JSON object under --json", async () => {
    const { ctx, deps } = context(FLAGS, true);

    await ask?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(`${JSON.stringify(ASKED)}\n`);
  });

  it("names the usage and exits 2 when neither --idea nor --issue is given, asking nobody", async () => {
    const { ctx, deps } = context({ ...FLAGS, idea: "" });

    expect(await ask?.run(ctx)).toBe(2);

    expect(askOwner).not.toHaveBeenCalled();
    expect(deps.stderr).toHaveBeenCalledWith(
      "Missing --idea or --issue; run `harness decision ask (--idea <number or slug> | --issue <number>) --category <name> (--question <text> | --question-file <path>) (--action <text> | --action-file <path>) [--ledger]`.\n",
    );
  });
});

describe("decision ask on a plain ticket (--issue)", () => {
  it("asks the owner on a plain ticket from --issue, with no idea in the question, and says where it was posted", async () => {
    vi.mocked(askOwner).mockResolvedValue(ASKED_ISSUE);
    const { ctx, deps } = context({
      issue: "2054",
      category: "credentials",
      question: "Which token?",
      action: "Store it in the overlay.",
    });

    expect(await ask?.run(ctx)).toBe(0);

    expect(askOwner).toHaveBeenCalledWith(PORTS, {
      issue: "2054",
      category: "credentials",
      question: "Which token?",
      action: "Store it in the overlay.",
    });
    expect(deps.stdout).toHaveBeenCalledWith(
      "Asked the owner about the issue at https://github.com/corekraft/kore/issues/2054: https://github.com/corekraft/kore/issues/2054#c1\n",
    );
  });

  it("prints the plain ticket's asked question as one JSON object under --json", async () => {
    vi.mocked(askOwner).mockResolvedValue(ASKED_ISSUE);
    const { ctx, deps } = context(
      { issue: "2054", category: "credentials", question: "Q", action: "A" },
      true,
    );

    await ask?.run(ctx);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify(ASKED_ISSUE)}\n`,
    );
  });
});

describe("decision ask refusals", () => {
  it("prints a refusal, and exits 1, when the question is not the owner's to answer", async () => {
    vi.mocked(askOwner).mockRejectedValue(
      new DecisionError("The question is the advisor's, so it is not posted."),
    );
    const { ctx, deps } = context(FLAGS);

    expect(await ask?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      "The question is the advisor's, so it is not posted.\n",
    );
  });
});

describe("decision ask takes the question and action from files", () => {
  it("asks the owner with the text the files hold, the same as the inline flags give", async () => {
    const { ctx, deps } = context({
      idea: "8",
      category: "credentials",
      "question-file": "q.md",
      "action-file": "a.md",
    });
    vi.mocked(deps.fs.readFile).mockImplementation((path) =>
      Promise.resolve(
        path === "/work/q.md"
          ? "  Which token?\n"
          : "Store it in the overlay.\n",
      ),
    );

    expect(await ask?.run(ctx)).toBe(0);

    expect(askOwner).toHaveBeenCalledWith(PORTS, {
      idea: "8",
      category: "credentials",
      question: "Which token?",
      action: "Store it in the overlay.",
    });
  });

  it("refuses --question with --question-file, naming both, and asks nobody", async () => {
    const { ctx, deps } = context({
      ...FLAGS,
      "question-file": "q.md",
    });

    expect(await ask?.run(ctx)).toBe(1);

    expect(askOwner).not.toHaveBeenCalled();
    expect(deps.fs.readFile).not.toHaveBeenCalled();
    expect(deps.stderr).toHaveBeenCalledWith(
      "--question and --question-file together are refused. Pass the text with --question <text> or the path with --question-file <path>, not both.\n",
    );
  });

  it("refuses a missing --action-file with its path and the fix, and asks nobody", async () => {
    const { ctx, deps } = context({
      idea: "8",
      category: "credentials",
      question: "Which token?",
      "action-file": "a.md",
    });
    vi.mocked(deps.fs.readFile).mockRejectedValue(missing("/work/a.md"));

    expect(await ask?.run(ctx)).toBe(1);

    expect(askOwner).not.toHaveBeenCalled();
    expect(deps.stderr).toHaveBeenCalledWith(
      "--action-file a.md does not exist. Write the action to that path with the Write tool, then rerun `harness decision ask`.\n",
    );
  });

  it("refuses an empty --question-file with its path and the fix, and asks nobody", async () => {
    const { ctx, deps } = context({
      idea: "8",
      category: "credentials",
      "question-file": "q.md",
      action: "Store it in the overlay.",
    });
    vi.mocked(deps.fs.readFile).mockResolvedValue("  \n");

    expect(await ask?.run(ctx)).toBe(1);

    expect(askOwner).not.toHaveBeenCalled();
    expect(deps.stderr).toHaveBeenCalledWith(
      "--question-file q.md is empty. Write the question into it with the Write tool, then rerun `harness decision ask`.\n",
    );
  });
});
