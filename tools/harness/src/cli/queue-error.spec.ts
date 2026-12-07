import { describe, expect, it } from "vitest";
import { repoFlagOf, rerunOf, short } from "./queue-error.js";

describe("rerunOf", () => {
  it("names the bare command when no repository was given", () => {
    expect(rerunOf(undefined)).toBe("harness queue merge");
  });

  it("names the repository given, so a rerun lands the same repository", () => {
    expect(rerunOf("corekraft/undercurrent")).toBe(
      "harness queue merge --repo corekraft/undercurrent",
    );
  });
});

describe("repoFlagOf", () => {
  it("adds nothing when no repository was given", () => {
    expect(repoFlagOf(undefined)).toBe("");
  });

  it("adds the --repo flag for the repository given", () => {
    expect(repoFlagOf("corekraft/undercurrent")).toBe(
      " --repo corekraft/undercurrent",
    );
  });
});

describe("short", () => {
  it("shortens a commit to its first seven characters", () => {
    expect(short("0123456789abcdef")).toBe("0123456");
  });
});
