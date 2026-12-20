import { describe, expect, it, vi } from "vitest";
import { contextOf, REPO, ROOT } from "./judge-command-support.js";
import { squashBodyOf } from "./judge-merge-verdict.js";

const DECLARED = "Adds the trailer.\n\nSafety pattern: feature-flagged";

function viewing(body: string) {
  const { context, run } = contextOf("42");
  run.mockResolvedValueOnce({
    code: 0,
    stdout: JSON.stringify({ body }),
    stderr: "",
  });
  return { context, run };
}

describe("squashBodyOf writes the Safety-pattern trailer of a squash commit", () => {
  it("keeps the body of the pull request and ends it with the pattern the body declares", async () => {
    const { context, run } = viewing(DECLARED);

    expect(await squashBodyOf(context, ROOT, REPO, 42)).toBe(
      `${DECLARED}\n\nSafety-pattern: feature-flagged`,
    );
    expect(run).toHaveBeenCalledWith(
      "gh",
      ["pr", "view", "42", "--repo", REPO, "--json", "body"],
      { cwd: ROOT },
    );
  });

  it("refuses a body with no Safety pattern line, names the pull request, and reads nothing more", async () => {
    const { context, run } = viewing("Adds the trailer.");

    await expect(squashBodyOf(context, ROOT, REPO, 42)).rejects.toThrow(
      /^PR #42 was not merged: The PR declares no safety pattern\./,
    );
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("takes the release footer pattern when the body declares none, on the release path", async () => {
    const { context } = viewing("Adds the trailer.");
    const footer = vi.fn().mockResolvedValue("no-behaviour-change");

    expect(await squashBodyOf(context, ROOT, REPO, 42, footer)).toBe(
      "Adds the trailer.\n\nSafety-pattern: no-behaviour-change",
    );
    expect(footer).toHaveBeenCalledTimes(1);
  });

  it("keeps the declared pattern over the release footer pattern", async () => {
    const { context } = viewing(DECLARED);
    const footer = vi.fn().mockResolvedValue("no-behaviour-change");

    expect(await squashBodyOf(context, ROOT, REPO, 42, footer)).toBe(
      `${DECLARED}\n\nSafety-pattern: feature-flagged`,
    );
    expect(footer).not.toHaveBeenCalled();
  });

  it("names the pull request when the release footer cannot supply a pattern", async () => {
    const { context } = viewing("Adds the trailer.");
    const footer = vi
      .fn()
      .mockRejectedValue(new Error("The pull-request-footer has no pattern."));

    await expect(squashBodyOf(context, ROOT, REPO, 42, footer)).rejects.toThrow(
      /^PR #42 was not merged: The pull-request-footer/,
    );
  });

  it("refuses when gh cannot read the body, and names the pull request", async () => {
    const { context, run } = contextOf("42");
    run.mockResolvedValueOnce({
      code: 1,
      stdout: "",
      stderr: "GitHub said no\n",
    });

    await expect(squashBodyOf(context, ROOT, REPO, 42)).rejects.toThrow(
      /^PR #42 was not merged: gh could not read its body: GitHub said no/,
    );
  });

  it("refuses an unreadable answer from gh, and names the pull request", async () => {
    const { context, run } = contextOf("42");
    run.mockResolvedValueOnce({ code: 0, stdout: "not json", stderr: "" });

    await expect(squashBodyOf(context, ROOT, REPO, 42)).rejects.toThrow(
      /^PR #42 was not merged: gh printed no readable body/,
    );
  });
});
