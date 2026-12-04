import { describe, expect, it, vi } from "vitest";
import { run } from "../src/cli/index.js";
import { recordOutcome, type Concluded } from "../src/outcome/index.js";
import { testHarness } from "../src/testing/index.js";

vi.mock("../src/outcome/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/outcome/index.js")>()),
  recordOutcome: vi.fn(),
}));
vi.mock("../src/idea/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../src/idea/index.js")>()),
  IdeaRepository: class {
    get = () =>
      Promise.resolve({
        number: "0099",
        issue: "2208",
        harness: {
          metric: "ownerRoutes.owner",
          direction: "down",
          window: "7d",
        },
      });
  },
}));

const LEDGER = "/repo/.kore/state/ledger.jsonl";
const ISSUE = "https://github.com/o/r/issues/2208";

describe("harness evaluate outside the built bundle, with no flag to read", () => {
  it("records and prints what it did before loop-self-change, running no process", async () => {
    const h = testHarness({
      env: { KORE_ROLE: "orchestrator", KORE_AGENT: "queue-x" },
    });
    vi.mocked(recordOutcome).mockResolvedValue({
      idea: "0099",
      result: "inconclusive",
      issue: ISSUE,
      published: { commented: true, labelled: true, closed: true },
    } as Concluded);
    h.files.set(
      LEDGER,
      `${JSON.stringify({
        schema: 1,
        id: "merge-41",
        source: "github",
        kind: "pr.merged",
        occurredAt: "2025-12-01T00:00:00.000Z",
        recordedAt: "2025-12-01T00:00:00.000Z",
        idea: "#2208",
        number: 41,
      })}\n`,
    );
    const before = h.out().length;

    const code = await run(
      ["evaluate", "--idea=99", `--ledger=${LEDGER}`],
      h.deps,
    );

    expect(h.err()).toBe("");
    expect(code).toBe(0);
    expect(h.runner.calls).toEqual([]);
    expect(vi.mocked(recordOutcome).mock.calls[0]?.[2]).toEqual({
      kind: "experiment",
      source: "comparison",
      result: "inconclusive",
      evidence:
        "ledger flow metric ownerRoutes.owner: 7d before 2025-12-01T00:00:00.000Z against the 7d after",
      summary:
        "ownerRoutes.owner went from none to 0 (expected down, noise threshold 10%): insufficient history.",
    });
    expect(h.out().slice(before)).toBe(
      `Idea 0099 inconclusive (none to 0); issue closed: ${ISSUE}\nFlagged: the change stays in place with outcome:inconclusive; no revert is issued.\n`,
    );
  });
});
