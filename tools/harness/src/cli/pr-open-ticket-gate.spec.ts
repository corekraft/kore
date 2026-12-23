import { beforeEach, describe, expect, it, vi } from "vitest";
import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";
import { mismatchRefusal, ticketGate } from "./pr-open-ticket-gate.js";
import { readTicketPattern } from "./pr-open-ticket.js";

vi.mock("./pr-open-ticket.js", () => ({
  readTicketPattern: vi.fn<typeof readTicketPattern>(),
}));

const run = vi.fn<Runner["run"]>();
const INPUT = {
  repo: "corekraft/kore",
  issue: 4361,
  pattern: "feature-flagged",
  patternOverride: undefined,
  mode: "enforce" as const,
};

beforeEach(() => {
  vi.mocked(readTicketPattern).mockReset();
  vi.mocked(readTicketPattern).mockResolvedValue("no-behaviour-change");
});

describe("ticketGate reads the ticket the PR refs, in its repository, through the runner", () => {
  it("reads the ticket with the runner, the root, the repository, the issue number and the flags", async () => {
    await ticketGate({ run }, "/repo", {
      ...INPUT,
      pattern: "no-behaviour-change",
    });
    expect(readTicketPattern).toHaveBeenCalledWith(
      { run },
      "/repo",
      "corekraft/kore",
      4361,
      { activation: false, stagedRelease: false },
    );
  });

  it("tells the ticket read that the judge-activation flag is on, when the gate says so", async () => {
    await ticketGate({ run }, "/repo", {
      ...INPUT,
      pattern: "no-behaviour-change",
      activation: true,
    });
    expect(readTicketPattern).toHaveBeenCalledWith(
      { run },
      "/repo",
      "corekraft/kore",
      4361,
      { activation: true, stagedRelease: false },
    );
  });

  it("tells the ticket read that the judge-staged-release flag is on, when the gate says so", async () => {
    await ticketGate({ run }, "/repo", {
      ...INPUT,
      pattern: "no-behaviour-change",
      stagedRelease: true,
    });
    expect(readTicketPattern).toHaveBeenCalledWith(
      { run },
      "/repo",
      "corekraft/kore",
      4361,
      { activation: false, stagedRelease: true },
    );
  });
});

describe("ticketGate refuses a pattern that differs from the ticket's in enforce, and warns in audit", () => {
  it("throws the mismatch in enforce, naming the ticket's pattern, the given pattern and the override", async () => {
    await expect(ticketGate({ run }, "/repo", INPUT)).rejects.toThrow(
      "pattern mismatch: the ticket names safety pattern no-behaviour-change, but --pattern is feature-flagged.",
    );
  });

  it("returns the mismatch as a warning in audit, and throws nothing", async () => {
    const warning = await ticketGate({ run }, "/repo", {
      ...INPUT,
      mode: "audit",
    });
    expect(warning).toContain(
      "pattern mismatch: the ticket names safety pattern no-behaviour-change",
    );
  });

  it("accepts the different pattern when an override carries the reason", async () => {
    await expect(
      ticketGate({ run }, "/repo", {
        ...INPUT,
        patternOverride: "The flag gates the rollout.",
      }),
    ).resolves.toBeUndefined();
  });

  it("accepts a declaration that matches the ticket's pattern", async () => {
    await expect(
      ticketGate({ run }, "/repo", {
        ...INPUT,
        pattern: "no-behaviour-change",
      }),
    ).resolves.toBeUndefined();
  });

  it("accepts any declaration for a ticket with no Safety pattern line, as before the gate", async () => {
    vi.mocked(readTicketPattern).mockResolvedValue(undefined);
    await expect(ticketGate({ run }, "/repo", INPUT)).resolves.toBeUndefined();
  });
});

describe("ticketGate follows the mode for a ticket it cannot read", () => {
  it("lets a failed read of the ticket stop the PR in enforce, without a decision on the pattern", async () => {
    const unreadable = new JudgeError("gh issue view failed");
    vi.mocked(readTicketPattern).mockRejectedValue(unreadable);
    await expect(ticketGate({ run }, "/repo", INPUT)).rejects.toBe(unreadable);
  });

  it("lets no --pattern-override past a ticket read that fails in enforce, so the override cannot bypass the refusal", async () => {
    const refusal = new JudgeError(
      "the ticket's Safety pattern line names yolo",
    );
    vi.mocked(readTicketPattern).mockRejectedValue(refusal);
    await expect(
      ticketGate({ run }, "/repo", {
        ...INPUT,
        patternOverride: "The flag gates the rollout.",
      }),
    ).rejects.toBe(refusal);
  });

  it("returns a failed read of the ticket as a warning in audit, and throws nothing", async () => {
    const unreadable = new JudgeError("gh issue view failed");
    vi.mocked(readTicketPattern).mockRejectedValue(unreadable);
    await expect(
      ticketGate({ run }, "/repo", { ...INPUT, mode: "audit" }),
    ).resolves.toBe("gh issue view failed");
  });

  it("returns a ticket line that names no safety pattern as a warning in audit, with the override", async () => {
    const refusal = new JudgeError(
      "the ticket's Safety pattern line names yolo, which is not a safety pattern.",
    );
    vi.mocked(readTicketPattern).mockRejectedValue(refusal);
    await expect(
      ticketGate({ run }, "/repo", {
        ...INPUT,
        mode: "audit",
        patternOverride: "The flag gates the rollout.",
      }),
    ).resolves.toBe(refusal.message);
  });

  it("rethrows an error that is not a judge refusal, in audit too", async () => {
    const crash = new TypeError("runner broke");
    vi.mocked(readTicketPattern).mockRejectedValue(crash);
    await expect(
      ticketGate({ run }, "/repo", { ...INPUT, mode: "audit" }),
    ).rejects.toBe(crash);
  });
});

describe("mismatchRefusal names the ticket's pattern, the given pattern and the override flag", () => {
  it("names both patterns, gives the two fixes, and says how to rerun", () => {
    expect(
      mismatchRefusal("no-behaviour-change", "feature-flagged", undefined),
    ).toBe(
      'pattern mismatch: the ticket names safety pattern no-behaviour-change, but --pattern is feature-flagged. Pass --pattern no-behaviour-change, or pass --pattern-override "<reason>" with the reason feature-flagged fits this change, then rerun `harness pr open`.',
    );
  });

  it("returns nothing when the ticket names no pattern", () => {
    expect(mismatchRefusal(undefined, "feature-flagged", undefined)).toBe(
      undefined,
    );
  });

  it("returns nothing when the declared pattern is the ticket's pattern", () => {
    expect(
      mismatchRefusal("feature-flagged", "feature-flagged", undefined),
    ).toBe(undefined);
  });

  it("returns nothing when an override is given, whatever the patterns", () => {
    expect(
      mismatchRefusal("no-behaviour-change", "feature-flagged", "A reason."),
    ).toBe(undefined);
  });
});
