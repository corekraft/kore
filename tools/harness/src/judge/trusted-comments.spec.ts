import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  markerAuthorsOn,
  ownerTrustOf,
  trustedAuthor,
} from "../marker-author/index.js";
import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { trustedPrComments, trustOf } from "./trusted-comments.js";

vi.mock("../marker-author/index.js");

const TRUST = { owner: "junners" };
const FS = {} as FileSystem;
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
