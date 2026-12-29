import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  markerAuthorsOn,
  ownerTrustOf,
  trustedAuthor,
} from "../marker-author/index.js";
import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { parsePrComments } from "./pr-comments.js";
import {
  ignoredVerdictLine,
  trustedPrComments,
  trustOf,
} from "./trusted-comments.js";

vi.mock("../marker-author/index.js");

const TRUST = { owner: "junners" };
const FS = {} as FileSystem;
const USER_ROW = {
  body: "looks good",
  created_at: "2026-11-14T12:00:00Z",
  user: { login: "junners", id: 6131635, type: "User" },
  performed_via_github_app: null,
};
const NO_USER_KEY_ROW = { body: "x", created_at: "t" };
const TYPELESS_ROW = {
  body: "y",
  created_at: "t",
  user: { login: "junners" },
  performed_via_github_app: null,
};
const DELETED_ACCOUNT_ROW = {
  body: "looks good",
  created_at: "2026-11-14T13:00:00Z",
  user: null,
  performed_via_github_app: null,
};
const parsedOf = (rows: unknown[]) => {
  const parsed = parsePrComments(JSON.stringify([rows]));
  if (parsed === undefined) {
    throw new Error("the raw rows did not parse");
  }
  return parsed;
};
const from = (author: string | undefined, type: string | undefined) => ({
  body: "text",
  author,
  type,
  createdAt: "2026-12-01T10:00:00Z",
});

beforeEach(() => {
  vi.mocked(trustedAuthor).mockReturnValue(false);
});

describe("trustedPrComments keeps every comment while marker-known-authors is off", () => {
  it("returns the comments as they are when there is no trust, and asks no author", () => {
    const comments = [from("someone", undefined), from("junners", "User")];
    expect(trustedPrComments(comments, undefined)).toBe(comments);
    expect(trustedAuthor).not.toHaveBeenCalled();
  });
});

describe("trustedPrComments keeps a comment only where trustedAuthor allows it", () => {
  it("asks trustedAuthor for each comment's login and type under the owner, and keeps what it allows", () => {
    vi.mocked(trustedAuthor).mockImplementation(
      (author) => author?.login === "junners",
    );
    const kept = trustedPrComments(
      [from("junners", "User"), from("kore-judge[bot]", "Bot")],
      TRUST,
    );
    expect(kept.map((c) => c.author)).toEqual(["junners"]);
    expect(trustedAuthor).toHaveBeenCalledWith(
      { login: "kore-judge[bot]", type: "Bot" },
      "junners",
    );
  });
});

describe("trustedPrComments refuses a comment list whose comments carry no author field", () => {
  it("refuses, and names the missing author field, when no comment has one", () => {
    expect(() =>
      trustedPrComments([from(undefined, undefined)], TRUST),
    ).toThrow(JudgeError);
    expect(() =>
      trustedPrComments([from(undefined, undefined)], TRUST),
    ).toThrow(/no author field/);
  });
});

describe("trustedPrComments refuses a comment list that carries no author type", () => {
  it("refuses, and names the missing type field, when no comment with an account has one", () => {
    expect(() =>
      trustedPrComments([from("junners", undefined)], TRUST),
    ).toThrow(/no type field/);
  });
});

describe("trustedPrComments reads the empty name as an account no list entry matches", () => {
  it("asks trustedAuthor about the empty name and keeps nothing it refuses, without refusing the list", () => {
    expect(trustedPrComments([from("", undefined)], TRUST)).toEqual([]);
    expect(trustedAuthor).toHaveBeenCalledWith(
      { login: "", type: "" },
      "junners",
    );
  });
});

describe("trustedPrComments refuses rows as gh returns them, through the parser", () => {
  it("refuses a list whose only row has no user key", () => {
    expect(() => trustedPrComments(parsedOf([NO_USER_KEY_ROW]), TRUST)).toThrow(
      /no author field/,
    );
  });

  it("refuses a list where one row has no user key, beside a row with an account", () => {
    expect(() =>
      trustedPrComments(parsedOf([USER_ROW, NO_USER_KEY_ROW]), TRUST),
    ).toThrow(/no author field/);
  });

  it("refuses a list where one row has an account but no type, beside a sound row", () => {
    expect(() =>
      trustedPrComments(parsedOf([USER_ROW, TYPELESS_ROW]), TRUST),
    ).toThrow(/no type field/);
  });
});

describe("trustedPrComments keeps none of a deleted account's row, and never refuses it, through the parser", () => {
  it("keeps nothing from the row and does not refuse it", () => {
    const parsed = parsedOf([DELETED_ACCOUNT_ROW]);
    expect(trustedPrComments(parsed, TRUST)).toEqual([]);
    expect(trustedAuthor).toHaveBeenCalledWith(
      { login: "", type: "" },
      "junners",
    );
  });
});

describe("ignoredVerdictLine names a verdict the filter left out, by count and pull request only", () => {
  const verdict = (author: string) => ({
    ...from(author, "User"),
    body: "principles-review: 2 violations",
  });

  it("prints one line with the count and the pull request, and no text or author", () => {
    vi.mocked(trustedAuthor).mockImplementation(
      (author) => author?.login === "junners",
    );
    const line = ignoredVerdictLine(
      [verdict("someone"), verdict("junners"), from("someone", "User")],
      TRUST,
      42,
    );
    expect(line).toBe(
      "Left out 1 comment on PR #42 that holds a verdict, because its author is not trusted (marker-known-authors).",
    );
    expect(line).not.toContain("someone");
    expect(line).not.toContain("2 violations");
  });

  it("uses the plural when the filter leaves out more than one verdict", () => {
    expect(
      ignoredVerdictLine([verdict("someone"), verdict("other")], TRUST, 42),
    ).toBe(
      "Left out 2 comments on PR #42 that hold a verdict, because their authors are not trusted (marker-known-authors).",
    );
  });

  it("prints nothing while the filter is off", () => {
    expect(
      ignoredVerdictLine([verdict("someone")], undefined, 42),
    ).toBeUndefined();
  });
});

describe("trustOf reads the owner trust only while the flag is on", () => {
  it("trusts nothing while the flag is off, and reads the trust with the flag off", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    vi.mocked(ownerTrustOf).mockResolvedValue({ value: undefined });
    await expect(trustOf(FS, "/repo")).resolves.toBeUndefined();
    expect(ownerTrustOf).toHaveBeenCalledWith(FS, "/repo", false);
  });

  it("returns the owner the trust read gives while the flag is on", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(ownerTrustOf).mockResolvedValue({ value: { owner: "junners" } });
    await expect(trustOf(FS, "/repo")).resolves.toEqual({ owner: "junners" });
  });

  it("throws the read's error as a JudgeError, so the command refuses", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    vi.mocked(ownerTrustOf).mockResolvedValue({ error: "no owner set" });
    await expect(trustOf(FS, "/repo")).rejects.toThrow(JudgeError);
    await expect(trustOf(FS, "/repo")).rejects.toThrow(/no owner set/);
  });
});

describe("ignoredVerdictLine prints nothing when the filter leaves out no verdict, and counts a verdict after a sender line", () => {
  const verdict = (
    author: string,
    body = "principles-review: 2 violations",
  ) => ({
    ...from(author, "User"),
    body,
  });

  it("prints nothing when every verdict is from a trusted account", () => {
    vi.mocked(trustedAuthor).mockReturnValue(true);
    expect(
      ignoredVerdictLine([verdict("junners"), verdict("junners")], TRUST, 42),
    ).toBeUndefined();
  });

  it("counts a verdict that starts after a sender line as a verdict the filter can leave out", () => {
    vi.mocked(trustedAuthor).mockReturnValue(false);
    expect(
      ignoredVerdictLine(
        [
          verdict(
            "someone",
            "sender: principles-review (review run)\nprinciples-review: 2 violations",
          ),
        ],
        TRUST,
        42,
      ),
    ).toBe(
      "Left out 1 comment on PR #42 that holds a verdict, because its author is not trusted (marker-known-authors).",
    );
  });
});
