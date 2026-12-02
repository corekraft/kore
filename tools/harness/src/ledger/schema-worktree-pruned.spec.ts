import { describe, expect, it } from "vitest";
import { KINDS, parseEvent } from "./schema.js";

const SHA = "a".repeat(40);
const pruned = {
  source: "claude",
  kind: "worktree.pruned",
  occurredAt: "2026-12-01T10:00:00.000Z",
  path: ".claude/worktrees/issue-2790-ledger-kind",
  branch: "issue-2790-ledger-kind",
  sha: SHA,
};

describe("worktree.pruned events", () => {
  it("is a kind the ledger knows", () => {
    expect(KINDS).toContain("worktree.pruned");
  });

  it("holds the worktree's path, its branch and the commit it was pruned at", () => {
    expect(parseEvent(pruned, "input")).toMatchObject({
      ok: true,
      event: pruned,
    });
  });

  it("takes a 64-digit commit name as well as a 40-digit one", () => {
    const sha256 = { ...pruned, sha: "b".repeat(64) };
    expect(parseEvent(sha256, "input")).toMatchObject({
      ok: true,
      event: sha256,
    });
  });

  it.each([
    ["path", undefined],
    ["branch", undefined],
    ["sha", undefined],
    ["path", ""],
    ["path", "worktrees/with\nnewline"],
    ["branch", "has a space"],
    ["sha", "abc1234"],
    ["sha", "G".repeat(40)],
    ["sha", `${"a".repeat(40)}\n`],
  ])("refuses a worktree.pruned with %s as %s", (field, value) => {
    expect(parseEvent({ ...pruned, [field]: value }, "input")).toMatchObject({
      ok: false,
      field,
    });
  });

  it("refuses the worktree fields on any other kind", () => {
    expect(
      parseEvent({ ...pruned, kind: "session.start" }, "input"),
    ).toMatchObject({ ok: false, field: "path" });
  });
});
