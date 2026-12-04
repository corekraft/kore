import { beforeEach, describe, expect, it } from "vitest";
import type { PrComment } from "./checks.js";
import {
  authorMarker,
  challengeMarker,
  readAuthor,
  selfChangeCheck,
} from "./self-change.js";

const HEAD = "a".repeat(40);
const OLD = "b".repeat(40);

const AUTHOR = { role: "writer", session: "w1", model: "claude-haiku-5-5" };
const OTHER = {
  role: "challenger",
  session: "c1",
  model: "claude-sonnet-5-5",
};

const writers = new Map<string, typeof AUTHOR>();

function comment(
  writer: typeof AUTHOR,
  verdict: "agree" | "disagree",
  more: { head?: string; author?: string; createdAt?: string } = {},
): PrComment {
  const body = `${writer.session}-${verdict}-${writers.size}\n${challengeMarker(verdict, more.head ?? HEAD)}`;
  writers.set(body, writer);
  return {
    body,
    author: more.author ?? "owner",
    createdAt: more.createdAt ?? "2026-12-04T10:00:00Z",
  };
}

const BODY = `sender: writer w1 (pr evidence)\n${authorMarker(AUTHOR)}\nSummary.`;

function check(comments: PrComment[], body = BODY) {
  return selfChangeCheck({ body, comments, headSha: HEAD }, ["owner"], (text) =>
    writers.get(text),
  );
}

beforeEach(() => {
  writers.clear();
});

describe("a self-change needs a challenger verdict from another model", () => {
  it("passes when a challenger on another model agrees with the current head", () => {
    expect(check([comment(OTHER, "agree")])).toEqual({ result: "pass" });
  });

  it("waits when no challenger has given a verdict", () => {
    expect(check([]).result).toBe("missing");
  });

  it("waits when the only verdict names an earlier head", () => {
    expect(check([comment(OTHER, "agree", { head: OLD })]).result).toBe(
      "missing",
    );
  });

  it("ignores a verdict from a login the judge does not trust", () => {
    expect(check([comment(OTHER, "agree", { author: "x" })]).result).toBe(
      "missing",
    );
  });

  it("ignores a verdict from a session that is not a challenger", () => {
    const writer = { ...OTHER, role: "writer" };
    expect(check([comment(writer, "agree")]).result).toBe("missing");
  });

  it("refuses a verdict from the author's model", () => {
    const same = { ...OTHER, model: AUTHOR.model };
    expect(check([comment(same, "agree")])).toMatchObject({
      result: "fail",
      detail: expect.stringContaining(AUTHOR.model),
    });
  });

  it("refuses a verdict from the author's own session", () => {
    const own = { ...OTHER, session: AUTHOR.session };
    expect(check([comment(own, "agree")]).result).toBe("fail");
  });

  it("refuses when the newest verdict disagrees", () => {
    const comments = [
      comment(OTHER, "disagree", { createdAt: "2026-12-04T11:00:00Z" }),
      comment(OTHER, "agree", { createdAt: "2026-12-04T10:00:00Z" }),
    ];
    expect(check(comments).result).toBe("fail");
  });

  it("says how to answer a disagreement", () => {
    expect(check([comment(OTHER, "disagree")]).detail).toContain(
      "read its reason on the PR, push a new head that answers it, then have a challenger run `harness judge challenge <pr>` again",
    );
  });

  it("refuses a PR whose body names no author model", () => {
    expect(check([comment(OTHER, "agree")], "unmarked")).toMatchObject({
      result: "fail",
      detail: expect.stringContaining("harness pr open"),
    });
  });
});

describe("the author marker names who wrote the change", () => {
  it("reads it whatever command signed the body last", () => {
    const other = `sender: orchestrator o1 (pr evidence)\n${authorMarker(AUTHOR)}\n`;
    expect(readAuthor(other)).toEqual({
      session: "w1",
      model: "claude-haiku-5-5",
    });
  });

  it("reads nothing from a body that names two authors", () => {
    const two = `${authorMarker(AUTHOR)}\n${authorMarker(OTHER)}\n`;
    expect(readAuthor(two)).toBeUndefined();
  });
});
