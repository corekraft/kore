import { beforeEach, describe, expect, it, vi } from "vitest";
import { numberedIssue } from "../idea/index.js";
import { contextWith, fakeLedger } from "./command-support.js";
import { routePorts } from "./decision-post-route.js";

// routePorts is the unit for its three ports: the comments on the brief issue, read through gh, whether the
// ledger holds an event for a verdict, and decision.route-checked through the ledger (#2254). The runner, the
// issue resolver and the ledger are fakes or mocks (ADR 0098). The command's use of them is in
// decision-post-verdict-on.spec.ts.

vi.mock("../idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../idea/index.js")>()),
  numberedIssue: vi.fn(),
}));
// The unit takes only the DecisionError class from the decision barrel, an error class that stays real.
vi.mock("../decision/index.js", async (importOriginal) => ({
  DecisionError: (await importOriginal<typeof import("../decision/index.js")>())
    .DecisionError,
}));

const ROOT = "/repo";
const ENV = {
  KORE_ROLE: "challenger",
  KORE_AGENT: "challenge-2254",
  KORE_MODEL: "claude-haiku-5-5",
};
const DIGEST = "d".repeat(64);

/** A runner whose gh calls answer with the given reply. */
function runnerReplying(
  reply: { code: number; stdout: string; stderr: string } = {
    code: 0,
    stdout: "{}",
    stderr: "",
  },
) {
  return vi.fn(() => Promise.resolve(reply));
}

/** A command context for the verdict operand, with its stdout and stderr captured. */
function contextFor(run: ReturnType<typeof runnerReplying>) {
  const stdout = vi.fn<(text: string) => void>();
  const stderr = vi.fn<(text: string) => void>();
  const ctx = contextWith(
    {
      root: vi.fn(() => Promise.resolve(ROOT)),
      runner: { run },
      clock: {
        now: vi.fn(() => new Date("2026-11-29T10:00:00Z")),
        sleep: vi.fn(() => Promise.resolve()),
      },
      fs: {},
      stdin: vi.fn(() => Promise.resolve("the verdict read from stdin")),
      stdout,
      stderr,
      env: ENV,
    },
    { issue: "2241" },
    false,
    "verdict",
  );
  return { ctx, stdout, stderr };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(numberedIssue).mockResolvedValue({
    number: "2241",
    repo: "corekraft/kore",
  });
});

describe("routePorts: the comments on the brief issue", () => {
  it("reads each comment's body and URL through gh, from the repository numberedIssue names", async () => {
    const run = runnerReplying({
      code: 0,
      stdout: JSON.stringify({
        comments: [
          { body: "first", url: "https://example.com/1" },
          { body: "second", url: "https://example.com/2" },
        ],
      }),
      stderr: "",
    });
    const { ledger } = fakeLedger();

    expect(
      await routePorts(contextFor(run).ctx, ROOT, ledger).comments(2241),
    ).toEqual([
      { body: "first", url: "https://example.com/1" },
      { body: "second", url: "https://example.com/2" },
    ]);
    expect(run).toHaveBeenCalledWith(
      "gh",
      [
        "issue",
        "view",
        "2241",
        "--repo",
        "corekraft/kore",
        "--json",
        "comments",
      ],
      { cwd: ROOT },
    );
  });

  it("reads a comment with no body as no verdict, so the check counts none of it", async () => {
    const run = runnerReplying({
      code: 0,
      stdout: JSON.stringify({ comments: [{}] }),
      stderr: "",
    });
    const { ledger } = fakeLedger();

    expect(
      await routePorts(contextFor(run).ctx, ROOT, ledger).comments(2241),
    ).toEqual([{ body: "", url: "" }]);
  });

  it("refuses, naming gh's reason, when the comments cannot be read", async () => {
    const run = runnerReplying({
      code: 1,
      stdout: "",
      stderr: "HTTP 404: not found",
    });
    const { ledger } = fakeLedger();

    await expect(
      routePorts(contextFor(run).ctx, ROOT, ledger).comments(2241),
    ).rejects.toThrow(/gh issue view failed for issue #2241[\s\S]*HTTP 404/);
  });

  it.each([
    ["names no comment list", "{}"],
    ["is not JSON", "not json"],
  ])(
    "refuses when the reply %s, rather than reading no verdicts from it",
    async (_name, stdout) => {
      const run = runnerReplying({ code: 0, stdout, stderr: "" });
      const { ledger } = fakeLedger();

      await expect(
        routePorts(contextFor(run).ctx, ROOT, ledger).comments(2241),
      ).rejects.toThrow(/printed no comment list for issue #2241/);
    },
  );
});

describe("routePorts: whether the ledger holds a verdict's event", () => {
  it("answers yes for the event of this issue, session and digest, and no for another digest", async () => {
    const { ledger, list } = fakeLedger([
      {
        kind: "decision.verdict",
        number: 2241,
        session: "challenge-2254",
        digest: DIGEST,
      },
    ]);
    const ports = routePorts(contextFor(runnerReplying()).ctx, ROOT, ledger);

    expect(
      await ports.recorded("decision.verdict", 2241, "challenge-2254", DIGEST),
    ).toBe(true);
    expect(
      await ports.recorded(
        "decision.verdict",
        2241,
        "challenge-2254",
        "e".repeat(64),
      ),
    ).toBe(false);
    expect(list).toHaveBeenCalledWith({
      kind: "decision.verdict",
      session: "challenge-2254",
    });
  });
});

describe("routePorts: decision.route-checked through the ledger", () => {
  it("records both doors for the issue, with the session, the digest and the time, as a decision.route-checked event", async () => {
    const { ledger, write } = fakeLedger();
    const { ctx } = contextFor(runnerReplying());

    expect(
      await routePorts(ctx, ROOT, ledger).recordRoute({
        number: 2241,
        checkDoor: "one-way",
        challengerDoor: "two-way",
        session: "challenge-2254",
        digest: DIGEST,
      }),
    ).toEqual({ ok: true });
    expect(write).toHaveBeenCalledWith(
      expect.objectContaining({
        source: "claude",
        kind: "decision.route-checked",
        occurredAt: "2026-11-29T10:00:00.000Z",
        number: 2241,
        checkDoor: "one-way",
        challengerDoor: "two-way",
        session: "challenge-2254",
        digest: DIGEST,
      }),
    );
  });

  it("returns the ledger's refusal, so the command can say what was not recorded", async () => {
    const { ledger } = fakeLedger([], {
      ok: false,
      field: "kind",
      message: "the ledger is full.",
    });
    const { ctx } = contextFor(runnerReplying());

    expect(
      await routePorts(ctx, ROOT, ledger).recordRoute({
        number: 2241,
        checkDoor: "two-way",
        challengerDoor: "two-way",
        session: "challenge-2254",
        digest: DIGEST,
      }),
    ).toEqual({ ok: false, message: "the ledger is full." });
  });
});
