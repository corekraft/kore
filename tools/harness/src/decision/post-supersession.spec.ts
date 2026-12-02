import { describe, expect, it, vi } from "vitest";
import { checkSuperseded, recordSupersession } from "./post-supersession.js";

// Both functions are units: their ports are plain functions the test supplies, and the only import they
// make besides DecisionError is the error class, which is real (ADR 0098).

const LABEL = "shape:decision";
const FILED = {
  number: 2600,
  url: "https://github.com/corekraft/kore/issues/2600",
};

describe("checkSuperseded: the earlier issue must be a decision the brief can supersede", () => {
  it("passes an earlier issue that carries the shape:decision label", async () => {
    const issueLabels = vi.fn(() =>
      Promise.resolve({ labels: [LABEL, "bug"] }),
    );

    await expect(
      checkSuperseded({ issueLabels }, 2189, LABEL),
    ).resolves.toBeUndefined();
    expect(issueLabels).toHaveBeenCalledWith(2189);
  });

  it("refuses an earlier issue without the label, naming the issue, the label and the fix", async () => {
    const issueLabels = vi.fn(() => Promise.resolve({ labels: ["bug"] }));

    await expect(checkSuperseded({ issueLabels }, 2189, LABEL)).rejects.toThrow(
      "Issue #2189 is not a shape:decision issue, so this brief cannot supersede it, and nothing is filed. Give --supersedes the number of an earlier decision issue, one labelled shape:decision, then rerun.",
    );
  });

  it("refuses an earlier issue with no labels at all, since it cannot carry the label", async () => {
    const issueLabels = vi.fn(() => Promise.resolve({ labels: [] }));

    await expect(checkSuperseded({ issueLabels }, 2189, LABEL)).rejects.toThrow(
      "Issue #2189 is not a shape:decision issue",
    );
  });

  it("refuses with the reader's own message when GitHub cannot read the issue", async () => {
    const issueLabels = vi.fn(() =>
      Promise.resolve({
        error:
          "gh issue view #2189 failed: not found. Check the number, then rerun.",
      }),
    );

    await expect(checkSuperseded({ issueLabels }, 2189, LABEL)).rejects.toThrow(
      "gh issue view #2189 failed: not found. Check the number, then rerun.",
    );
  });
});

describe("recordSupersession: decision.superseded is recorded for the filed brief", () => {
  it("records the filed brief's issue and the earlier issue it supersedes", async () => {
    const supersede = vi.fn(() => Promise.resolve({ ok: true as const }));

    await recordSupersession({ supersede }, FILED, 2189);

    expect(supersede).toHaveBeenCalledWith({ number: 2600, supersedes: 2189 });
  });

  it("refuses an unrecorded supersession with the brief's URL, the reason, and the rerun that records only decision.superseded", async () => {
    const supersede = vi.fn(() =>
      Promise.resolve({ ok: false as const, message: "the ledger is full." }),
    );

    await expect(
      recordSupersession({ supersede }, FILED, 2189),
    ).rejects.toThrow(
      new RegExp(
        `${FILED.url}[\\s\\S]*decision\\.superseded was not recorded[\\s\\S]*the ledger is full[\\s\\S]*rerun the same command with --supersedes 2189 and the same brief[\\s\\S]*records only decision\\.superseded`,
      ),
    );
  });
});
