import { describe, expect, it } from "vitest";
import { prSearch, queryOf, setup } from "./github-signals-support.js";

const A = "a".repeat(40);
const B = "b".repeat(40);
const C = "c".repeat(40);
const commit = (sha: string, message: string, date: string) => ({
  sha,
  commit: { message, committer: { date } },
});

describe("pollSignals reverts", () => {
  it('records a commit on main whose subject starts Revert " or whose body says it reverts a commit', async () => {
    const t = setup({
      "repos/corekraft/kore/commits": [
        commit(A, 'Revert "feat: secret" (#9)', "2026-01-05T10:00:00Z"),
        commit(
          B,
          "fix: undo it\n\nThis reverts commit 0123456789abcdef.",
          "2026-01-05T11:00:00Z",
        ),
        commit(C, "feat: reverting nothing", "2026-01-05T12:00:00Z"),
      ],
    });
    await t.poll();
    const events = (await t.stored()).filter((e) => e.kind === "main.revert");
    expect(events.map((e) => [e.id, e.occurredAt])).toEqual([
      [`github:main.revert:${A}`, "2026-01-05T10:00:00Z"],
      [`github:main.revert:${B}`, "2026-01-05T11:00:00Z"],
    ]);
    expect(JSON.stringify(events)).not.toMatch(/secret/);
  });

  it("does not count a pull request merely titled Revert: only what landed on main", async () => {
    const t = setup({
      "pr list": [
        { number: 9, mergedAt: "2026-01-05T10:00:00Z", title: 'Revert "x"' },
      ],
    });
    await t.poll();
    expect((await t.stored()).filter((e) => e.kind === "main.revert")).toEqual(
      [],
    );
  });

  it("asks for main's commits since the window start", async () => {
    const t = setup({});
    await t.poll();
    expect(t.calls.find((c) => c.includes("/commits"))).toContain(
      "commits?sha=main&since=2026-01-31T00:00:00Z&per_page=100&page=1",
    );
  });

  it("fails closed when main's commits since the window start run past the page bound, naming the bound and the start", async () => {
    const t = setup({
      "repos/corekraft/kore/commits": Array.from({ length: 100 }, () =>
        commit(C, "feat: y", "2026-01-31T12:00:00Z"),
      ),
    });
    expect(await t.poll()).toEqual({
      ok: false,
      message:
        "gh api commits had more than 1000 entries since 2026-01-31T00:00:00Z, the most one poll reads (MAX_PAGES in github-gh.ts), so some would be missing. The window starts a day before the latest recorded signal, and nothing is recorded until a poll succeeds, so every later poll starts there too; --since only moves the start earlier. Raise MAX_PAGES to read the whole window.",
    });
    expect(await t.stored()).toEqual([]);
  });
});

const comment = (id: number, login: string, at: string, issue = 7) => ({
  id,
  created_at: at,
  issue_url: `https://api.github.com/repos/corekraft/kore/issues/${issue}`,
  user: { login },
  body: "secret",
});
const issueEvent = (id: number, login: string, at: string, number = 8) => ({
  id,
  event: "labeled",
  created_at: at,
  issue: { number },
  actor: { login },
});

/** A full page of 100 issue events by another login, all at the given minute. */
const full = (minute: string) =>
  Array.from({ length: 100 }, (_, i) =>
    issueEvent(i + 1, "claude[bot]", `2026-01-05T10:${minute}:00Z`),
  );

describe("pollSignals owner actions", () => {
  it("records only the owner's comments, issue events and pull request reviews, by number and time", async () => {
    const t = setup({
      "issues/comments": [
        comment(1, "junners", "2026-01-05T10:00:00Z"),
        comment(2, "someone-else", "2026-01-05T10:01:00Z"),
      ],
      "issues/events": [
        issueEvent(5, "junners", "2026-01-05T10:02:00Z"),
        issueEvent(6, "claude[bot]", "2026-01-05T10:03:00Z"),
      ],
      "is:pr": prSearch([
        {
          number: 12,
          updatedAt: "2026-01-05T10:05:00Z",
          reviews: {
            totalCount: 2,
            nodes: [
              {
                id: "PRR_a",
                author: { login: "junners" },
                submittedAt: "2026-01-05T10:04:00Z",
                body: "secret",
              },
              {
                id: "PRR_b",
                author: { login: "other" },
                submittedAt: "2026-01-05T10:05:00Z",
              },
            ],
          },
        },
      ]),
    });
    await t.poll();
    const events = (await t.stored()).filter((e) => e.kind === "owner.action");
    expect(events.map((e) => [e.number, e.occurredAt])).toEqual([
      [7, "2026-01-05T10:00:00Z"],
      [8, "2026-01-05T10:02:00Z"],
      [12, "2026-01-05T10:04:00Z"],
    ]);
    expect(JSON.stringify(events)).not.toMatch(/secret|junners/);
  });

  it("bounds a first poll to a day before now, so a long history never hits the page cap", async () => {
    const t = setup({ "issues/events": full("30") });
    const first = await t.poll();
    expect(first.ok).toBe(true);
  });
});

describe("pollSignals owner actions past the page bound (#2481)", () => {
  it("records what it read, and warns naming the stretch it did not reach, when more events arrived since the last owner action than it can page through", async () => {
    // Page 1 opens with the owner's event; every page is full, so the listing runs past the bound.
    const t = setup({
      "issues/events": (text: string) => ({
        stdout: JSON.stringify(
          queryOf(text).get("page") === "1"
            ? [
                issueEvent(500, "junners", "2026-01-05T10:31:00Z"),
                ...full("30").slice(1),
              ]
            : full("30"),
        ),
      }),
    });
    await t.ledger.record({
      id: "github:owner.action:event:0",
      source: "github",
      kind: "owner.action",
      occurredAt: "2026-01-05T09:00:00Z",
      number: 1,
    });
    const result = await t.poll();
    expect(result.ok && result.warnings).toEqual([
      "gh api issues/events reached back only to 2026-01-05T10:30:00Z after 1000 entries, the most one poll reads (MAX_PAGES in github-gh.ts). What it read is recorded. Its entries from 2026-01-04T09:00:00Z to 2026-01-05T10:30:00Z stay unrecorded under this bound, by design. To record them, raise MAX_PAGES in github-gh.ts and poll once more with --since 2026-01-04T09:00:00Z.",
    ]);
    expect(
      (await t.stored())
        .filter((e) => e.kind === "owner.action")
        .map((e) => e.id),
    ).toEqual(["github:owner.action:event:0", "github:owner.action:event:500"]);
  });
});
