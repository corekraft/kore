import { describe, expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { upstreamFigures } from "./retro-audit-upstream.js";
import {
  DAY,
  MERGED,
  NOW,
  RULE,
  fix,
  iso,
  merged,
  portsOf,
  sampleOf,
  sendBack,
  wouldPass,
} from "./retro-audit-upstream-support.js";

describe("upstreamFigures counts each would-pass pull request once, from audit and enforced passes alike", () => {
  it("counts one would-pass pull request per number, whatever its heads and whether audit or enforce wrote it", async () => {
    const row = await upstreamFigures(
      [
        wouldPass(1, MERGED - DAY),
        wouldPass(1, MERGED - DAY, "def5678"),
        wouldPass(2, MERGED - DAY, "abc1234", "guard.pass"),
      ],
      0,
      portsOf({}),
    );

    expect(row.warnings).toBe(2);
  });

  it("leaves out other rules' events and events before the window starts", async () => {
    const other = {
      kind: "guard.audit",
      label: "judge-charter-review",
      id: "judge.audit:3:abc1234:judge-charter-review",
      occurredAt: iso(MERGED - DAY),
    } as LedgerEvent;

    const row = await upstreamFigures(
      [other, wouldPass(4, MERGED - 2 * DAY)],
      MERGED,
      portsOf({}),
    );

    expect(row.warnings).toBe(0);
  });

  it("keeps heeded and overridden at zero, so the rule never reads as a promotable audit", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY)],
      0,
      portsOf({ 1: merged(MERGED) }, { 1: [] }),
    );

    expect(row).toMatchObject({ rule: RULE, heeded: 0, overridden: 0 });
  });
});

describe("upstreamFigures labels a merged pull request a false positive when a send-back follows it", () => {
  it("counts a send-back after the merge as a false positive", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY), sendBack(1, MERGED + DAY)],
      0,
      portsOf({ 1: merged(MERGED) }, { 1: [] }),
    );

    expect(row.falsePositives).toBe(1);
    expect(row.sample).toBe("false positive");
  });

  it("does not count a send-back that came before the merge, which is the normal send-back", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY), sendBack(1, MERGED - 2 * DAY)],
      0,
      portsOf({ 1: merged(MERGED) }, { 1: [] }),
    );

    expect(row.falsePositives).toBe(0);
  });
});

describe("upstreamFigures labels a merged pull request a false positive when a fix or a revert names it within 14 days", () => {
  it("counts a fix pull request that names the PR and merged within 14 days", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY)],
      0,
      portsOf({ 1: merged(MERGED) }, { 1: [fix(MERGED + 2 * DAY, 1)] }),
    );

    expect(row.falsePositives).toBe(1);
  });

  it("counts a revert that names the PR", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY)],
      0,
      portsOf(
        { 1: merged(MERGED) },
        {
          1: [
            {
              mergedAt: iso(MERGED + DAY),
              title: 'Revert "feat: add the gate"',
              body: "Reverts #1",
            },
          ],
        },
      ),
    );

    expect(row.falsePositives).toBe(1);
  });
});

describe("upstreamFigures does not count a follow-up that does not name the PR as a fix or revert of it", () => {
  it("does not count a follow-up that names a different PR whose number starts the same", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY)],
      0,
      portsOf(
        { 1: merged(MERGED) },
        {
          1: [
            {
              mergedAt: iso(MERGED + DAY),
              title: "fix(harness): another thing",
              body: "Refs #10",
            },
          ],
        },
      ),
    );

    expect(row.falsePositives).toBe(0);
  });

  it("does not count a follow-up that is neither a fix nor a revert", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY)],
      0,
      portsOf(
        { 1: merged(MERGED) },
        { 1: [fix(MERGED + DAY, 1, "feat(harness): add a second gate")] },
      ),
    );

    expect(row.falsePositives).toBe(0);
  });

  it("does not count a fix that merged after the 14 days", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY)],
      0,
      portsOf(
        { 1: merged(MERGED) },
        { 1: [fix(MERGED + 15 * DAY, 1, "fix(harness): late")] },
      ),
    );

    expect(row.falsePositives).toBe(0);
  });

  it("treats a PR whose follow-up read fails as unreadable, not clean", async () => {
    const row = await upstreamFigures(
      [wouldPass(1, MERGED - DAY)],
      0,
      portsOf({ 1: merged(MERGED) }, { 1: undefined }),
    );

    expect(row).toMatchObject({ unresolved: 1, falsePositives: 0 });
    expect(row.sample).toBe("unreadable");
  });
});

describe("upstreamFigures reports ready only at 10 clean pull requests, no false positive and 14 days of window", () => {
  it("reports ready with 10 clean samples, no false positive and 14 days of window", async () => {
    const { events, states, followUps } = sampleOf(10);

    const row = await upstreamFigures(events, 0, portsOf(states, followUps));

    expect(row).toMatchObject({ sample: "ready", falsePositives: 0 });
  });

  it("reports too few with 9 clean samples, never ready", async () => {
    const { events, states, followUps } = sampleOf(9);

    const row = await upstreamFigures(events, 0, portsOf(states, followUps));

    expect(row.sample).toBe("too few");
  });
});

describe("upstreamFigures holds the sample back while the window or the 14 days are short", () => {
  it("reports too few when the window is shorter than 14 days, even with 10 clean samples", async () => {
    const { events, states, followUps } = sampleOf(10);

    const row = await upstreamFigures(
      events,
      NOW - 13 * DAY,
      portsOf(states, followUps),
    );

    expect(row.sample).toBe("too few");
  });

  it("does not count a merged pull request as clean before its 14 days have passed", async () => {
    const { events, states, followUps } = sampleOf(10);

    const row = await upstreamFigures(
      events,
      0,
      portsOf(states, followUps, MERGED + 5 * DAY),
    );

    expect(row).toMatchObject({ sample: "too few", unresolved: 10 });
  });

  it("reports a false positive in the window and never ready, even with 10 clean samples", async () => {
    const { events, states, followUps } = sampleOf(10);
    followUps[100] = [fix(MERGED + DAY, 100)];

    const row = await upstreamFigures(events, 0, portsOf(states, followUps));

    expect(row).toMatchObject({ sample: "false positive", falsePositives: 1 });
  });
});

describe("upstreamFigures never reports ready while a pull request is unreadable", () => {
  it("reports unreadable, never ready, when a follow-up read fails", async () => {
    const { events, states, followUps } = sampleOf(10);
    followUps[105] = undefined;

    const row = await upstreamFigures(events, 0, portsOf(states, followUps));

    expect(row).toMatchObject({ sample: "unreadable", unresolved: 1 });
  });

  it("treats a pull request whose state cannot be read as unreadable, not clean", async () => {
    const row = await upstreamFigures(
      [wouldPass(7, MERGED - DAY)],
      0,
      portsOf({}, {}),
    );

    expect(row).toMatchObject({ sample: "unreadable", unresolved: 1 });
  });
});
