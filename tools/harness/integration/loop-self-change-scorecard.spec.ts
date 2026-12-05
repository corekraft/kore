import { describe, expect, it } from "vitest";
import { run } from "../src/cli/index.js";
import { renderScorecard, scorecardOf } from "../src/goal/index.js";
import { Ledger } from "../src/ledger/index.js";
import { linked, record } from "../src/testing/index.js";

const LEDGER = "/repo/.kore/state/ledger.jsonl";

describe("a kept and a reverted self-change both show on the scorecard", () => {
  it("lists the confirmed idea as kept and the reverted one as reverted", async () => {
    const { h } = await linked();
    expect(await run([...record(), "--ledger", LEDGER], h.deps)).toBe(0);
    expect(
      await run(
        [
          "ledger",
          "record",
          "--ledger",
          LEDGER,
          "--source",
          "claude",
          "--kind",
          "harness-change-reverted",
          "--idea",
          "0002",
          "--number",
          "90",
          "--occurred-at",
          h.deps.clock.now().toISOString(),
        ],
        h.deps,
      ),
    ).toBe(0);
    const { fs, clock, ids } = h.deps;
    const { events } = await new Ledger(fs, clock, ids, LEDGER).list({});
    const card = scorecardOf(
      {
        facts: {
          closed: [],
          mergedLinks: new Set(),
          events,
          inFlight: [],
          decisions: [],
        },
        open: [],
        harnessIdeas: new Set(["0001", "0002"]),
        skippedLines: 0,
      },
      "",
      new Date(clock.now().getTime() + 60_000),
    );
    expect(renderScorecard(card)).toContain(
      "Loop ideas kept: 0001; reverted: 0002",
    );
  });
});
