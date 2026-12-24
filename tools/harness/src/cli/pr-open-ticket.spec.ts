import { describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { readTicketPattern } from "./pr-open-ticket.js";

function runnerReplying(code: number, stdout: string, stderr = "") {
  const run = vi.fn<Runner["run"]>();
  run.mockResolvedValue({ code, stdout, stderr });
  return { run };
}

const bodyJson = (body: string) => JSON.stringify({ body });

describe("readTicketPattern reads the ticket's body through gh, in the repository it targets", () => {
  it("runs gh issue view for the issue with the repository and the root as cwd", async () => {
    const runner = runnerReplying(0, bodyJson(""));
    await readTicketPattern(runner, "/repo", "corekraft/kore", 4361);
    expect(runner.run).toHaveBeenCalledWith(
      "gh",
      ["issue", "view", "4361", "--repo", "corekraft/kore", "--json", "body"],
      { cwd: "/repo" },
    );
  });
});

describe("readTicketPattern returns the safety pattern the ticket names", () => {
  it("returns the pattern on the ticket's Safety pattern line", async () => {
    const runner = runnerReplying(
      0,
      bodyJson("## Problem\n\nText.\n\nSafety pattern: no-behaviour-change\n"),
    );
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).toBe("no-behaviour-change");
  });

  it("ignores a Safety pattern line inside an HTML comment, which the template leaves behind", async () => {
    const runner = runnerReplying(
      0,
      bodyJson("<!-- Safety pattern: feature-flagged -->\nNo declaration.\n"),
    );
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).toBeUndefined();
  });

  it("ignores a mention of the Safety pattern line in the middle of a sentence", async () => {
    const runner = runnerReplying(
      0,
      bodyJson("Each ticket has a Safety pattern: line; this one has none.\n"),
    );
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).toBeUndefined();
  });

  it("returns nothing for a ticket with no Safety pattern line, so the writer's pattern stands", async () => {
    const runner = runnerReplying(0, bodyJson("## Problem\n\nNo pattern.\n"));
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).toBeUndefined();
  });

  it("returns nothing for a Safety pattern line with no value after it", async () => {
    const runner = runnerReplying(0, bodyJson("Safety pattern:\n\nNext.\n"));
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).toBeUndefined();
  });

  it("returns the pattern name from a backticked value, and ignores the prose after it", async () => {
    const runner = runnerReplying(
      0,
      bodyJson("Safety pattern: `no-behaviour-change` (records only).\n"),
    );
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).toBe("no-behaviour-change");
  });

  it("returns the pattern name when punctuation follows it, as a sentence or a list would", async () => {
    const runner = runnerReplying(
      0,
      bodyJson(
        "Safety pattern: feature-flagged. Owner: pending.\n\nSafety pattern: feature-flagged, hc-sessions off\n",
      ),
    );
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).toBe("feature-flagged");
  });

  it("refuses a value that names no safety pattern, and says how to fix the ticket's line", async () => {
    const runner = runnerReplying(0, bodyJson("Safety pattern: yolo\n"));
    await expect(
      readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).rejects.toThrow(
      'the ticket\'s Safety pattern line names "yolo", which is not a safety pattern. Fix that line to one of no-behaviour-change, feature-flagged, dark-launched, branch-by-abstraction, expand-contract, or none, then rerun `harness pr open`.',
    );
  });
});

describe("readTicketPattern accepts the activation pattern only while the judge-activation flag is on", () => {
  it("accepts a ticket that names activation while the flag is on", async () => {
    const runner = runnerReplying(0, bodyJson("Safety pattern: activation\n"));
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361, {
        activation: true,
      }),
    ).toBe("activation");
  });

  it("refuses a ticket that names activation while the flag is off, as a value that is not a pattern", async () => {
    const runner = runnerReplying(0, bodyJson("Safety pattern: activation\n"));
    await expect(
      readTicketPattern(runner, "/repo", "corekraft/kore", 4361, {
        activation: false,
      }),
    ).rejects.toThrow('names "activation", which is not a safety pattern');
  });
});

describe("readTicketPattern refuses when gh cannot give it the ticket, and never guesses that there is no pattern", () => {
  it("refuses with gh's error and the fix when gh exits non-zero", async () => {
    const runner = runnerReplying(1, "", "HTTP 401: Bad credentials\n");
    const read = readTicketPattern(runner, "/repo", "corekraft/kore", 4361);
    await expect(read).rejects.toThrow(JudgeError);
    await expect(read).rejects.toThrow(
      "gh issue view failed for the --issue ticket in corekraft/kore: HTTP 401: Bad credentials.",
    );
    await expect(read).rejects.toThrow("Check `gh auth status`");
  });

  it("refuses output that is not JSON, rather than reading it as a ticket with no pattern", async () => {
    const runner = runnerReplying(0, "not json");
    await expect(
      readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).rejects.toThrow("printed no body for the --issue ticket");
  });

  it("refuses a reply that has no body string", async () => {
    const runner = runnerReplying(0, JSON.stringify({ title: "Ticket" }));
    await expect(
      readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).rejects.toThrow("printed no body for the --issue ticket");
  });
});

describe("readTicketPattern accepts staged-release only while the judge-staged-release flag is on", () => {
  it("refuses a ticket that names staged-release while the flag is off", async () => {
    const runner = runnerReplying(
      0,
      bodyJson("Safety pattern: staged-release\n"),
    );
    await expect(
      readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).rejects.toThrow(
      "The staged-release pattern is off: the judge-staged-release flag is off in the local overlay",
    );
  });

  it("tells the writer to change the ticket's Safety pattern line, then rerun pr open", async () => {
    const runner = runnerReplying(
      0,
      bodyJson("Safety pattern: staged-release\n"),
    );
    await expect(
      readTicketPattern(runner, "/repo", "corekraft/kore", 4361),
    ).rejects.toThrow(
      "Change the Safety pattern line of the ticket to a pattern that fits the diff, then rerun `harness pr open`.",
    );
  });

  it("returns staged-release for a ticket that names it while the flag is on", async () => {
    const runner = runnerReplying(
      0,
      bodyJson("Safety pattern: staged-release\n"),
    );
    expect(
      await readTicketPattern(runner, "/repo", "corekraft/kore", 4361, {
        stagedRelease: true,
      }),
    ).toBe("staged-release");
  });
});
