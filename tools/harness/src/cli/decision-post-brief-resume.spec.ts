import { describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { resumePorts } from "./decision-post-brief.js";

// The resume ports a rerun of a brief reads GitHub and the ledger through (#2777), each with its collaborators
// supplied (ADR 0098): the runner and the ledger are plain objects, and the decision barrel is mocked to the
// one constant the brief carries.

vi.mock("../decision/index.js", () => ({ BRIEF_LABEL: "shape:decision" }));

const ROOT = "/repo";
const TITLE = "Decision: Which store holds the backups?";
const ISSUE = {
  number: 2600,
  url: "https://github.com/corekraft/kore/issues/2600",
  title: TITLE,
  body: "the brief text",
};

type Ledger = Parameters<typeof resumePorts>[2];

function portsWith(stdout: string, code = 0, events: readonly object[] = []) {
  const run = vi.fn(
    (_command: string, _args: readonly string[], _options: unknown) =>
      Promise.resolve({ code, stdout, stderr: "boom" }),
  );
  const list = vi.fn(() => Promise.resolve({ events }));
  const command = {
    deps: { runner: { run } },
  } as unknown as CommandContext;
  const ledger = { list } as unknown as Ledger;
  return { run, list, ports: resumePorts(command, ROOT, ledger) };
}

describe("filedWithTitle: the brief issues GitHub holds under a title", () => {
  it("lists the shape:decision issues whose title contains this one, with their bodies, through gh", async () => {
    const { run, ports } = portsWith(JSON.stringify([ISSUE]));

    expect(await ports.filedWithTitle(TITLE)).toEqual({ issues: [ISSUE] });
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "list",
        "--label",
        "shape:decision",
        "--state",
        "all",
        "--search",
        'in:title "Decision: Which store holds the backups?"',
        "--limit",
        "100",
        "--json",
        "number,url,title,body",
      ],
      { cwd: ROOT },
    );
  });

  it("drops double quotes from the search phrase, so gh reads one quoted phrase", async () => {
    const { run, ports } = portsWith("[]");

    expect(await ports.filedWithTitle('Decision: Is "A" best?')).toEqual({
      issues: [],
    });
    expect(run.mock.calls[0]?.[1]).toContain('in:title "Decision: Is A best?"');
  });

  it("refuses a gh failure, naming gh's reason, the fix, and that nothing is filed", async () => {
    const { ports } = portsWith("", 1);

    expect(await ports.filedWithTitle(TITLE)).toEqual({
      error:
        "gh issue list failed: boom. Check `gh auth status`, then rerun the same command; nothing is filed.",
    });
  });

  it("refuses gh output that is not a list of issues, saying the earlier filing cannot be found", async () => {
    const { ports } = portsWith('[{"number":2600}]');

    expect(await ports.filedWithTitle(TITLE)).toEqual({
      error:
        "gh issue list printed no issue list, so a brief filed under this title cannot be found. Check GitHub, then rerun the same command; nothing is filed.",
    });
  });
});

describe("briefRecorded: whether the ledger holds decision.brief-posted for an issue", () => {
  it("is true when the ledger holds the brief's event for that issue", async () => {
    const { list, ports } = portsWith("", 0, [
      { kind: "decision.brief-posted", number: 2600 },
    ]);

    expect(await ports.briefRecorded(2600)).toBe(true);
    expect(list).toHaveBeenCalledWith({ kind: "decision.brief-posted" });
  });

  it("is false when the ledger holds the event only for another issue", async () => {
    const { ports } = portsWith("", 0, [
      { kind: "decision.brief-posted", number: 2599 },
    ]);

    expect(await ports.briefRecorded(2600)).toBe(false);
  });
});
