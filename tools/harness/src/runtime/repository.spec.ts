import { describe, expect, it } from "vitest";
import {
  DEFAULT_REPOSITORY,
  REPOSITORY_OPTIONS,
  readRepository,
} from "./repository.js";

describe("DEFAULT_REPOSITORY names the repository the harness reads without a flag", () => {
  it("is corekraft/kore", () => {
    expect(DEFAULT_REPOSITORY).toBe("corekraft/kore");
  });
});

describe("REPOSITORY_OPTIONS declares the --repo flag for a command's options", () => {
  it("declares repo as a string option, ready to spread into a command", () => {
    expect(REPOSITORY_OPTIONS).toEqual({ repo: "string" });
  });
});

describe("readRepository reads the --repo flag", () => {
  it("returns no repository when the flag is absent, so the command keeps its default", () => {
    expect(readRepository({})).toEqual({ ok: true, value: undefined });
  });

  it("returns the repository when the flag is a valid owner/name", () => {
    expect(readRepository({ repo: "corekraft/undercurrent" })).toEqual({
      ok: true,
      value: "corekraft/undercurrent",
    });
  });

  it("accepts a repository name with dots, underscores and hyphens", () => {
    expect(readRepository({ repo: "corekraft/kore.docs_v2-old" })).toEqual({
      ok: true,
      value: "corekraft/kore.docs_v2-old",
    });
  });

  it("rejects the empty string and says what to pass instead", () => {
    const result = readRepository({ repo: "" });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      error: expect.stringContaining("corekraft/kore"),
    });
  });

  it("rejects a value with a space and names the bad value", () => {
    const result = readRepository({ repo: "corekraft kore" });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      error: expect.stringContaining("corekraft kore"),
    });
  });

  it("rejects a value with two slashes and names the bad value", () => {
    const result = readRepository({ repo: "corekraft//kore" });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      error: expect.stringContaining("corekraft//kore"),
    });
  });

  it("rejects a value with three parts and names the bad value", () => {
    const result = readRepository({ repo: "corekraft/kore/extra" });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      error: expect.stringContaining("corekraft/kore/extra"),
    });
  });

  it("rejects a value with no slash at all", () => {
    const result = readRepository({ repo: "kore" });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ error: expect.stringContaining("kore") });
  });

  it("rejects the flag given without a value, since it parses as a boolean", () => {
    const result = readRepository({ repo: true });
    expect(result.ok).toBe(false);
    expect(result).toMatchObject({
      error: expect.stringContaining("corekraft/kore"),
    });
  });
});
