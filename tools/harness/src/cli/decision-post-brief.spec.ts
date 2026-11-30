import { describe, expect, it, vi } from "vitest";
import type { CommandContext } from "../runtime/index.js";
import { supersedesOf, supersessionPorts } from "./decision-post-brief.js";

// The two units tested directly, each with its collaborators supplied (ADR 0098): the runner, the clock and the
// ledger are plain objects, and the decision barrel is mocked to its one constant, the label the brief carries.

vi.mock("../decision/index.js", () => ({ BRIEF_LABEL: "shape:decision" }));

const ROOT = "/repo";

type Ledger = Parameters<typeof supersessionPorts>[2];

function portsWith(
  stdout: string,
  code = 0,
  record: { ok: true } | { ok: false; message: string } = { ok: true },
) {
  const run = vi.fn(() => Promise.resolve({ code, stdout, stderr: "boom" }));
  const ledgerRecord = vi.fn(() => Promise.resolve(record));
  const command = {
    deps: {
      runner: { run },
      clock: { now: () => new Date("2026-11-30T10:00:00Z") },
    },
  } as unknown as CommandContext;
  const ledger = { record: ledgerRecord } as unknown as Ledger;
  return {
    run,
    ledgerRecord,
    ports: supersessionPorts(command, ROOT, ledger),
  };
}

describe("supersedesOf: the earlier decision --supersedes names", () => {
  it("names no decision when the flag is absent, so the brief supersedes none", () => {
    expect(supersedesOf({})).toEqual({ options: {} });
  });

  it("reads a positive issue number as the brief's supersedes", () => {
    expect(supersedesOf({ supersedes: "2189" })).toEqual({
      options: { supersedes: 2189 },
    });
  });

  it.each(["0", "-1", "1.5", "2189x", ""])(
    "refuses --supersedes %j, which is not an issue number, naming the value and the fix",
    (raw) => {
      expect(supersedesOf({ supersedes: raw })).toEqual({
        error: `--supersedes "${raw}" is not an issue number: give the earlier decision's number alone, such as --supersedes 2189.`,
      });
    },
  );
});

describe("supersessionPorts: the earlier issue's labels through gh, and decision.superseded in the ledger", () => {
  it("reads the earlier issue's labels from gh, in the checkout, and names them", async () => {
    const { run, ports } = portsWith('{"labels":[{"name":"shape:decision"}]}');

    expect(await ports.issueLabels(2189)).toEqual({
      labels: ["shape:decision"],
    });
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "2189", "--json", "labels"],
      { cwd: ROOT },
    );
  });

  it("refuses an issue gh cannot read, naming gh's reason and the fix", async () => {
    const { ports } = portsWith("", 1);

    expect(await ports.issueLabels(2189)).toEqual({
      error:
        "gh issue view #2189 failed: boom. Check `gh auth status` and that issue #2189 exists, then rerun.",
    });
  });

  it("refuses gh output that names no labels, saying the label cannot be checked", async () => {
    const { ports } = portsWith("{}");

    expect(await ports.issueLabels(2189)).toEqual({
      error:
        "gh issue view printed no labels for #2189, so its shape:decision label cannot be checked. Check the issue on GitHub, then rerun.",
    });
  });

  it("records decision.superseded with the new issue, the earlier one and the clock's time", async () => {
    const { ports, ledgerRecord } = portsWith("{}");

    expect(await ports.supersede({ number: 2600, supersedes: 2189 })).toEqual({
      ok: true,
    });
    expect(ledgerRecord).toHaveBeenCalledWith({
      source: "claude",
      kind: "decision.superseded",
      occurredAt: "2026-11-30T10:00:00.000Z",
      number: 2600,
      supersedes: 2189,
    });
  });

  it("returns the ledger's refusal as its message, so the brief says the event was not recorded", async () => {
    const { ports } = portsWith("{}", 0, {
      ok: false,
      message: "the ledger is full.",
    });

    expect(await ports.supersede({ number: 2600, supersedes: 2189 })).toEqual({
      ok: false,
      message: "the ledger is full.",
    });
  });
});
