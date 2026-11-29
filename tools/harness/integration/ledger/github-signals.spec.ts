import { describe, expect, it } from "vitest";
import { queryOf, run, runsPage, setup } from "./github-signals-support.js";

describe("pollSignals workflow runs", () => {
  it("records main's check conclusions and the nightly's, at the time GitHub concluded them", async () => {
    const t = setup({
      "workflows/check.yml/runs": [
        run(1, "success", "2026-01-05T10:00:00Z"),
        run(2, "failure", "2026-01-05T11:00:00Z"),
      ],
      "workflows/nightly.yml/runs": [run(3, "success", "2026-01-06T03:20:00Z")],
    });
    expect(await t.poll()).toMatchObject({ ok: true, recorded: 3 });
    const events = await t.stored();
    expect(events.map((e) => [e.kind, e.outcome, e.occurredAt])).toEqual([
      ["ci.main", "success", "2026-01-05T10:00:00Z"],
      ["ci.main", "failure", "2026-01-05T11:00:00Z"],
      ["ci.nightly", "success", "2026-01-06T03:20:00Z"],
    ]);
    expect(JSON.stringify(events)).not.toMatch(/secret/);
  });

  it("counts every conclusion but success as a failure: a cancelled or never-started run is not dropped", async () => {
    const t = setup({
      "workflows/check.yml/runs": [
        run(1, "timed_out", "2026-01-05T10:00:00Z"),
        run(2, "cancelled", "2026-01-05T11:00:00Z"),
        run(3, "startup_failure", "2026-01-05T12:00:00Z"),
        run(4, "success", "2026-01-05T13:00:00Z"),
      ],
    });
    await t.poll();
    expect((await t.stored()).map((e) => e.outcome)).toEqual([
      "failure",
      "failure",
      "failure",
      "success",
    ]);
  });

  it("asks for push runs on main and scheduled nightly runs only, so a run an agent dispatches is not counted", async () => {
    const t = setup({});
    await t.poll();
    const check = t.calls.find((c) => c.includes("check.yml"));
    expect(check).toContain("branch=main");
    expect(check).toContain("event=push");
    expect(t.calls.find((c) => c.includes("nightly.yml"))).toContain(
      "event=schedule",
    );
  });
});

describe("pollSignals workflow runs, first attempts and bounds", () => {
  it("records a re-run's first attempt, not the result it was re-run to", async () => {
    const t = setup({
      "workflows/check.yml/runs": [
        run(7, "success", "2026-01-05T12:00:00Z", 2),
      ],
      "actions/runs/7/attempts/1": () => ({
        stdout: JSON.stringify({
          conclusion: "failure",
          updated_at: "2026-01-05T10:00:00Z",
        }),
      }),
    });
    await t.poll();
    expect(
      (await t.stored()).map((e) => [e.kind, e.outcome, e.occurredAt]),
    ).toEqual([["ci.main", "failure", "2026-01-05T10:00:00Z"]]);
  });

  it("does not look up the attempts of a run it already holds", async () => {
    const t = setup({
      "workflows/check.yml/runs": [
        run(7, "success", "2026-01-05T12:00:00Z", 2),
      ],
      "actions/runs/7/attempts/1": () => ({
        stdout: JSON.stringify({
          conclusion: "failure",
          updated_at: "2026-01-05T10:00:00Z",
        }),
      }),
    });
    await t.poll();
    await t.poll();
    expect(t.calls.filter((c) => c.includes("attempts/1"))).toHaveLength(1);
  });

  it("appends nothing the second time", async () => {
    const t = setup({
      "workflows/check.yml/runs": [run(1, "success", "2026-01-05T10:00:00Z")],
    });
    await t.poll();
    expect(await t.poll()).toMatchObject({ ok: true, recorded: 0 });
  });

  it("reads the page after a full one, so no run is missing", async () => {
    const runs = Array.from({ length: 150 }, (_, i) =>
      run(i + 1, "success", "2026-01-05T10:00:00Z"),
    );
    const t = setup({ "workflows/check.yml/runs": runs });
    expect(await t.poll()).toMatchObject({ ok: true, recorded: 150 });
  });

  it("refuses a window past the page bound, instead of recording part of it", async () => {
    const runs = Array.from({ length: 2001 }, (_, i) =>
      run(i + 1, "success", "2026-01-05T10:00:00Z"),
    );
    const t = setup({ "workflows/check.yml/runs": runs });
    const result = await t.poll();
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toMatch(
      /more than 1000 runs.*--since/,
    );
    expect(await t.stored()).toEqual([]);
  });

  it("bounds the run list by --since, which lets a full history be polled a day at a time, oldest first (#2517)", async () => {
    const t = setup({});
    await t.poll("2026-01-05T10:00:00Z");
    const check = t.calls.filter((c) => c.includes("check.yml"));
    expect(check[0]).toContain(
      "created=2026-01-05T10%3A00%3A00Z..2026-01-06T10%3A00%3A00Z",
    );
    // The last two days before now are read with no upper bound, as one window was before.
    expect(check.at(-1)).toContain("created=%3E%3D2026-01-30T10%3A00%3A00Z");
  });
});

describe("pollSignals failures", () => {
  it("names the failing gh call and records nothing", async () => {
    const t = setup({}, 1);
    const result = await t.poll();
    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toMatch(
      /gh check\.yml runs failed/,
    );
    expect(await t.stored()).toEqual([]);
  });

  it("reports a rate limit with the time to retry", async () => {
    const t = setup({
      "/actions/workflows/": () => ({
        code: 1,
        stderr: "HTTP 403: API rate limit exceeded",
      }),
      rate_limit: () => ({
        stdout: JSON.stringify({
          resources: { core: { reset: 1_800_000_000 } },
        }),
      }),
    });
    const result = await t.poll();
    expect(result.ok ? "" : result.message).toMatch(
      /rate limit.*Retry after 2027-01-15T08:00:00.000Z/,
    );
  });
});

describe("pollSignals --since cannot skip a failure", () => {
  const all = [
    run(1, "failure", "2026-01-05T10:00:00Z"),
    run(2, "success", "2026-01-08T10:00:00Z"),
  ];
  /**
   * The runs API filters by created, from the window start the call names, `>=from` or a closed
   * day `from..to` with both ends included, and pages what it keeps.
   */
  const filtered = (text: string) => {
    const created = queryOf(text).get("created") ?? "";
    const [from = "", to = "9999"] = created.startsWith(">=")
      ? [created.slice(2)]
      : created.split("..");
    return {
      stdout: JSON.stringify(
        runsPage(
          all.filter((r) => r.updated_at >= from && r.updated_at <= to),
          text,
        ),
      ),
    };
  };

  it("still records a failure that a later --since would step over, once any signal is recorded", async () => {
    const t = setup({ "workflows/check.yml/runs": filtered });
    await t.ledger.record({
      id: "github:ci.main:0",
      source: "github",
      kind: "ci.main",
      occurredAt: "2026-01-04T10:00:00Z",
      outcome: "success",
    });
    await t.poll("2026-01-07T00:00:00Z");
    const outcomes = (await t.stored()).map((e) => [e.id, e.outcome]);
    expect(outcomes).toContainEqual(["github:ci.main:1", "failure"]);
    expect(outcomes).toContainEqual(["github:ci.main:2", "success"]);
  });

  it("lets --since reach back further than the default", async () => {
    const t = setup({ "workflows/check.yml/runs": filtered });
    await t.ledger.record({
      id: "github:ci.main:0",
      source: "github",
      kind: "ci.main",
      occurredAt: "2026-01-09T10:00:00Z",
      outcome: "success",
    });
    await t.poll("2026-01-01T00:00:00Z");
    expect((await t.stored()).map((e) => e.id)).toContain("github:ci.main:1");
  });
});
