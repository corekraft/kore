import { beforeEach, describe, expect, it, vi } from "vitest";
import { contextWith, fakeLedger } from "./command-support.js";
import { decisionCommands } from "./decision-commands.js";
import { openLedger } from "./ledger-commands.js";

vi.mock("./ledger-commands.js");

const ROOT = "/repo";
const ENV = {
  KORE_ROLE: "researcher",
  KORE_AGENT: "decide-2251",
  KORE_MODEL: "claude-haiku-5-5",
};
const ISSUE_URL = "https://github.com/corekraft/kore/issues/2600";
const BRIEF = [
  "### Question",
  "",
  "Which store holds the backups?",
  "",
  "### Declared category",
  "",
  "Architecture (a new dependency or external service, a change of who owns a resource)",
  "",
  "### Options",
  "",
  "- A: the object store",
  "- B: the local disk",
  "",
  "### Evidence links",
  "",
  "- #2246",
  "",
  "### Recommendation",
  "",
  "Option A.",
  "",
  "### Two-way-door tests",
  "",
  "- [x] Behind an off flag, or changes no behaviour",
  "- [ ] git revert undoes it completely",
  "- [x] No external effect: nothing bought, published, emailed or issued as a credential",
  "- [ ] Destroys nothing and supersedes no accepted ADR",
  "",
  "### What was tried to make it reversible",
  "",
  "A flag.",
  "",
  "### Unblocks",
  "",
  "#101 and #102",
  "",
  "### Recommended default and its date, or none",
  "",
  "Option B, 2026-12-10",
].join("\n");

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

const post = () => decisionCommands["post"];

beforeEach(() => {
  vi.mocked(openLedger).mockResolvedValue({ ledger: fakeLedger().ledger });
});

describe("decision post brief: the operand", () => {
  it("refuses a missing operand with the usage line and exit 2, with no gh call", async () => {
    const { ctx, deps, run } = context({}, false, null);

    expect(await post()?.run(ctx)).toBe(2);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringContaining("harness decision post brief"),
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses an operand it does not know, with exit 2", async () => {
    const { ctx, run } = context({}, false, "verdict");

    expect(await post()?.run(ctx)).toBe(2);
    expect(run).not.toHaveBeenCalled();
  });
});

describe("decision post brief: filing", () => {
  it("reads the brief from stdin and files it with gh, labelled shape:decision", async () => {
    const { ctx, run } = context();

    expect(await post()?.run(ctx)).toBe(0);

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
      expect.objectContaining({
        cwd: ROOT,
        input: expect.stringContaining(
          "sender: researcher decide-2251 (decision post brief)",
        ),
      }),
    );
  });

  it("prints the filed issue's number and URL", async () => {
    const { ctx, deps } = context();

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(
      `Filed brief issue #2600: ${ISSUE_URL}\n`,
    );
  });

  it("prints the new issue as one object under --json", async () => {
    const { ctx, deps } = context({}, true);

    expect(await post()?.run(ctx)).toBe(0);

    expect(deps.stdout).toHaveBeenCalledWith(
      `${JSON.stringify({ number: 2600, url: ISSUE_URL })}\n`,
    );
  });

  it("records decision.brief-posted with the issue's number and its category", async () => {
    const { ledger, write } = fakeLedger();
    vi.mocked(openLedger).mockResolvedValueOnce({ ledger });
    const { ctx } = context();

    expect(await post()?.run(ctx)).toBe(0);

    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "claude",
        kind: "decision.brief-posted",
        number: 2600,
        label: "architecture",
        role: "researcher",
        session: "decide-2251",
        writerModel: "claude-haiku-5-5",
      }),
    );
  });
});

describe("decision post brief: refusals", () => {
  it("refuses an incomplete brief, naming the missing field, with exit 1 and no gh call", async () => {
    const { ctx, deps, run } = context({
      stdin: BRIEF.replace("### Question", "### Asked"),
    });

    expect(await post()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(expect.stringMatching(/Question/));
    expect(run).not.toHaveBeenCalled();
  });

  it("refuses a session with no recorded model, naming how to spawn one, with no gh call", async () => {
    const { ctx, deps, run } = context({
      env: { KORE_ROLE: "researcher", KORE_AGENT: "decide-2251" },
    });

    expect(await post()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringMatching(
        /KORE_MODEL is not set[\s\S]*harness session spawn/,
      ),
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("opens the ledger before filing, so a missing ledger files nothing", async () => {
    vi.mocked(openLedger).mockResolvedValueOnce({
      error: "no ledger under this checkout.",
    });
    const { ctx, deps, run } = context();

    expect(await post()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      "no ledger under this checkout.\n",
    );
    expect(run).not.toHaveBeenCalled();
  });

  it("fails with gh's reason when the issue cannot be created", async () => {
    const run = runnerReplying({
      code: 1,
      stdout: "",
      stderr: "HTTP 403: label shape:decision not found",
    });
    const { ctx, deps } = context({ run });

    expect(await post()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringMatching(/gh issue create failed[\s\S]*HTTP 403/),
    );
  });
});

describe("decision post brief: the edges of filing and recording", () => {
  it("refuses, naming what gh printed, when its output is not an issue URL", async () => {
    const run = runnerReplying({ code: 0, stdout: "created\n", stderr: "" });
    const { ctx, deps } = context({ run });

    expect(await post()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringMatching(/printed "created", not an issue URL/),
    );
  });

  it("says the issue was filed but not recorded, with its URL, and not to file it again", async () => {
    vi.mocked(openLedger).mockResolvedValueOnce({
      ledger: fakeLedger([], {
        ok: false,
        field: "number",
        message: "the ledger is full.",
      }).ledger,
    });
    const { ctx, deps } = context();

    expect(await post()?.run(ctx)).toBe(1);
    expect(deps.stderr).toHaveBeenCalledWith(
      expect.stringMatching(
        new RegExp(
          `${ISSUE_URL}[\\s\\S]*not recorded[\\s\\S]*Do not file it again`,
        ),
      ),
    );
  });
});
