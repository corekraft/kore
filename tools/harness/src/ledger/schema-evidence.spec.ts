// The judge-evidence ledger kinds (ADR 0195, #2206): a would-refuse and a would-pass with evidence
// missing, each naming the pull request, its head commit and the reason.
import { describe, expect, it } from "vitest";
import { KINDS, POLLER_KINDS, parseEvent } from "./schema.js";

const HEAD = "0123456789abcdef0123456789abcdef01234567";
const refuse = {
  source: "github",
  kind: "evidence.would-refuse",
  occurredAt: "2026-11-29T10:00:00.000Z",
  number: 2206,
  head: HEAD,
  label: "evidence-stale",
};
const missing = {
  ...refuse,
  kind: "evidence.would-pass-missing",
  label: "evidence-missing",
};

const verdict = {
  ...refuse,
  kind: "evidence.verdict",
  head: "995ea18e",
  label: "false",
};

const fieldOf = (input: unknown): string => {
  const result = parseEvent(input, "input");
  return result.ok ? "" : result.field;
};

describe("ledger event schema, the judge-evidence kinds", () => {
  it("offers both kinds", () => {
    expect(KINDS).toEqual(
      expect.arrayContaining([
        "evidence.would-refuse",
        "evidence.would-pass-missing",
      ]),
    );
  });

  it.each([refuse, missing])(
    "accepts a $kind naming the PR, its head commit and the reason",
    (event) => {
      expect(parseEvent(event, "input")).toEqual({ ok: true, event });
    },
  );

  it.each(["number", "head", "label"])(
    "refuses a would-refuse with no %s, since each names the PR, the head and the reason",
    (field) => {
      expect(fieldOf({ ...refuse, [field]: undefined })).toBe(field);
      expect(fieldOf({ ...missing, [field]: undefined })).toBe(field);
    },
  );

  it("refuses a head that is not a commit SHA", () => {
    expect(fieldOf({ ...refuse, head: "main" })).toBe("head");
    expect(fieldOf({ ...refuse, head: "abc12" })).toBe("head");
  });

  it("accepts an abbreviated head of seven hex digits", () => {
    expect(parseEvent({ ...refuse, head: "abc1234" }, "input").ok).toBe(true);
  });

  it("refuses a head on any other kind, so it is never stored where no reader expects it", () => {
    expect(
      fieldOf({
        source: "github",
        kind: "pr.checked",
        occurredAt: "2026-11-29T10:00:00.000Z",
        number: 12,
        label: "none",
        head: HEAD,
      }),
    ).toBe("head");
  });
});

describe("ledger event schema, the advisor's verdict on a would-refuse (#2406)", () => {
  it("is a kind only the poller writes, read from the advisor's decision comment", () => {
    expect(KINDS).toContain("evidence.verdict");
    expect(POLLER_KINDS).toContain("evidence.verdict");
  });

  it("accepts a verdict naming the PR, the head the question names and real or false", () => {
    expect(parseEvent(verdict, "input")).toEqual({ ok: true, event: verdict });
  });

  it.each(["number", "head", "label"])(
    "refuses a verdict with no %s, since it is paired with a would-refuse by PR and head",
    (field) => {
      expect(fieldOf({ ...verdict, [field]: undefined })).toBe(field);
    },
  );
});
