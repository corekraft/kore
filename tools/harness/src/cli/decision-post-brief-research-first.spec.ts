import { beforeEach, describe, expect, it, vi } from "vitest";
import { FlagError } from "../flag/index.js";
import {
  decisionResearchFirstOn,
  postBrief,
  type PostedBrief,
} from "../decision/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { postCommands } from "./decision-post-commands.js";
import { openLedger } from "./ledger-commands.js";

// `decision post brief` with decision-research-first (#2471): the command reads the flag from the checkout's local
// overlay and hands it to postBrief, which reads the reversibility section's five lines only when it is on. The flag
// reader, postBrief and the ledger are mocked, so each test asserts what the command hands them and prints (ADR 0098).

vi.mock("../decision/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../decision/index.js")>()),
  postBrief: vi.fn(),
  decisionResearchFirstOn: vi.fn(),
}));
vi.mock("./ledger-commands.js");

const ROOT = "/repo";
const ISSUE_URL = "https://github.com/corekraft/kore/issues/2600";
const BRIEF = "the brief text read from stdin";
const POSTED: PostedBrief = {
  number: 2600,
  url: ISSUE_URL,
  category: "architecture",
  title: "Decision: Which store holds the backups?",
};

/** The brief command's context, with the checkout's filesystem and its output captured; `json` sets --json. */
function contextFor(json = false) {
  const fs = { marker: "the checkout's filesystem" };
  const deps = {
    root: vi.fn(() => Promise.resolve(ROOT)),
    runner: { run: vi.fn() },
    clock: {
      now: vi.fn(() => new Date("2026-11-30T10:00:00Z")),
      sleep: vi.fn(() => Promise.resolve()),
    },
    fs,
    stdin: vi.fn(() => Promise.resolve(BRIEF)),
    stdout: vi.fn<(text: string) => void>(),
    stderr: vi.fn<(text: string) => void>(),
    env: {
      KORE_ROLE: "researcher",
      KORE_AGENT: "decide-2471",
      KORE_MODEL: "claude-haiku-5-5",
    },
  };
  const ctx = contextWith(deps, {}, json, "brief");
  return { ctx, deps, fs };
}

const post = () => postCommands["post"];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
  vi.mocked(postBrief).mockResolvedValue(POSTED);
});

describe("decision post brief with decision-research-first on", () => {
  it("reads the flag from the checkout's filesystem, at the checkout's root", async () => {
    vi.mocked(decisionResearchFirstOn).mockResolvedValue(true);
    const { ctx, fs } = contextFor();

    await post()?.run(ctx);

    expect(decisionResearchFirstOn).toHaveBeenCalledWith(fs, ROOT);
  });

  it("hands postBrief researchFirst true, so a brief missing one of the five lines is refused", async () => {
    vi.mocked(decisionResearchFirstOn).mockResolvedValue(true);
    const { ctx } = contextFor();

    expect(await post()?.run(ctx)).toBe(0);

    expect(postBrief).toHaveBeenCalledWith(expect.any(Object), BRIEF, {
      researchFirst: true,
    });
  });
});

describe("decision post brief with decision-research-first off: main's post", () => {
  it("hands postBrief researchFirst false, so the brief is parsed as on main", async () => {
    vi.mocked(decisionResearchFirstOn).mockResolvedValue(false);
    const { ctx } = contextFor();

    expect(await post()?.run(ctx)).toBe(0);

    expect(postBrief).toHaveBeenCalledWith(expect.any(Object), BRIEF, {
      researchFirst: false,
    });
  });

  it("prints main's line with exit 0, naming the filed issue", async () => {
    vi.mocked(decisionResearchFirstOn).mockResolvedValue(false);
    const { ctx, deps } = contextFor();

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(
      `Filed brief issue #2600: ${ISSUE_URL}\n`,
    );
  });
});

describe("decision post brief: a flag that cannot be read files nothing", () => {
  it("refuses with exit 1 and the flag's message when the overlay is malformed, with nothing filed", async () => {
    vi.mocked(decisionResearchFirstOn).mockRejectedValue(
      new FlagError("the local overlay is not valid JSON."),
    );
    const { ctx, deps } = contextFor();

    expect(await post()?.run(ctx)).toBe(1);

    expect(deps.stderr).toHaveBeenCalledWith(
      "the local overlay is not valid JSON.\n",
    );
    expect(postBrief).not.toHaveBeenCalled();
  });
});
