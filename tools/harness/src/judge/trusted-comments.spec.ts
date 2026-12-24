import { describe, expect, it, vi } from "vitest";
import { markerAuthorsOn } from "../marker-author/index.js";
import type { FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";
import { trustedPrComments, trustOf } from "./trusted-comments.js";

vi.mock("../marker-author/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../marker-author/index.js")>()),
  markerAuthorsOn: vi.fn(),
}));

const TRUST = { owner: "junners" };
const from = (author: string, type: string | undefined) => ({
  body: "text",
  author,
  type,
  createdAt: "2026-12-01T10:00:00Z",
});

describe("trustedPrComments keeps every comment while marker-known-authors is off", () => {
  it("returns the comments as they are when there is no trust", () => {
    const comments = [from("someone", undefined), from("junners", "User")];
    expect(trustedPrComments(comments, undefined)).toBe(comments);
  });
});

describe("trustedPrComments keeps a comment only from a known account", () => {
  it("keeps the owner as a user and a kore app as a bot", () => {
    const kept = trustedPrComments(
      [from("junners", "User"), from("kore-judge[bot]", "Bot")],
      TRUST,
    );
    expect(kept.map((c) => c.author)).toEqual(["junners", "kore-judge[bot]"]);
  });

  it("drops a user named as an app, an unlisted bot and an app login without its suffix", () => {
    const kept = trustedPrComments(
      [
        from("kore-judge[bot]", "User"),
        from("github-actions[bot]", "Bot"),
        from("kore-judge", "Bot"),
      ],
      TRUST,
    );
    expect(kept).toEqual([]);
  });
});

describe("trustedPrComments refuses a comment list that carries no author type", () => {
  it("refuses, and names the missing type field", () => {
    expect(() =>
      trustedPrComments([from("junners", undefined)], TRUST),
    ).toThrow(JudgeError);
    expect(() =>
      trustedPrComments([from("junners", undefined)], TRUST),
    ).toThrow(/no type field/);
  });
});

describe("trustedPrComments reads a comment with no account as untrusted", () => {
  it("leaves out a list where every comment has no account, without refusing it", () => {
    expect(
      trustedPrComments([from("", undefined), from("", undefined)], TRUST),
    ).toEqual([]);
  });
});

describe("trustOf reads the owner trust only while the flag is on", () => {
  const fsWith = (text = "") =>
    ({
      exists: async () => text !== "",
      readFile: async () => text,
    }) as unknown as FileSystem;

  it("trusts nothing while the flag is off", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(false);
    await expect(trustOf(fsWith(), "/repo")).resolves.toBeUndefined();
  });

  it("trusts the configured owner while the flag is on", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    await expect(
      trustOf(fsWith('{"ownerLogin":"junners"}'), "/repo"),
    ).resolves.toEqual({ owner: "junners" });
  });

  it("refuses, and names ownerLogin, while the flag is on and no owner is set", async () => {
    vi.mocked(markerAuthorsOn).mockResolvedValue(true);
    await expect(trustOf(fsWith("{}"), "/repo")).rejects.toThrow(JudgeError);
    await expect(trustOf(fsWith("{}"), "/repo")).rejects.toThrow(/ownerLogin/);
  });
});
