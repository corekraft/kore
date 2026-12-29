import { beforeEach, describe, expect, it, vi } from "vitest";
import { environments, FlagError, readOverlay } from "../flag/index.js";
import type { CommandContext } from "../runtime/index.js";
import { localFlagOn, startReviewAtOpen } from "./pr-open-review.js";
import { fixture, URL } from "./pr-open-support.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn<typeof environments>(),
  readOverlay: vi.fn<typeof readOverlay>(),
}));

function flag(on: boolean | undefined) {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockResolvedValue({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: on === undefined ? {} : { "review-at-open": on },
  });
}

function flagPerRoot(onByRoot: Record<string, boolean>) {
  vi.mocked(environments).mockResolvedValue(["local"]);
  vi.mocked(readOverlay).mockImplementation(async (_fs, root) => ({
    environment: "local",
    path: "infra/environments/local/environment.yaml",
    text: "",
    features: { "review-at-open": onByRoot[root] === true },
  }));
}

beforeEach(() => {
  vi.mocked(environments).mockReset();
  vi.mocked(readOverlay).mockReset();
});

describe("pr open starts the principles review for the PR it just opened when review-at-open is on", () => {
  it("starts exactly one background review for the new PR number and does not wait for it", async () => {
    flag(true);
    const f = fixture({});
    f.run.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    expect(await startReviewAtOpen(f.context, URL)).toBeUndefined();
    expect(f.run).toHaveBeenCalledExactlyOnceWith(
      "sh",
      [
        "-c",
        "mkdir -p .kore/state && exec node skills/bin/harness.mjs review run 9 >> .kore/state/review-at-open-9.log 2>&1",
      ],
      { cwd: "/repo", detached: true },
    );
  });
});

describe("pr open starts the review in the review root, not in the root of its command", () => {
  it("checks for the bundle and starts the review in the review root, though the command runs in a result worktree", async () => {
    flag(true);
    const f = fixture({});
    f.run.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    const context = {
      ...f.context,
      deps: {
        ...f.context.deps,
        root: () => Promise.resolve("/repo/.claude/worktrees/ticket-9-result"),
        reviewRoot: () => Promise.resolve("/repo"),
      },
    } as CommandContext;
    expect(await startReviewAtOpen(context, URL)).toBeUndefined();
    expect(f.exists).toHaveBeenCalledWith("/repo/skills/bin/harness.mjs");
    expect(f.run).toHaveBeenCalledExactlyOnceWith(
      "sh",
      [
        "-c",
        "mkdir -p .kore/state && exec node skills/bin/harness.mjs review run 9 >> .kore/state/review-at-open-9.log 2>&1",
      ],
      { cwd: "/repo", detached: true },
    );
  });
});

describe("pr open reads review-at-open from the review root, not from the folder of its result", () => {
  it("starts the review when the review root has the flag on, though the folder of the result has it off", async () => {
    flagPerRoot({
      "/repo": true,
      "/repo/.claude/worktrees/ticket-9-result": false,
    });
    const f = fixture({});
    f.run.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    const context = {
      ...f.context,
      deps: {
        ...f.context.deps,
        root: () => Promise.resolve("/repo/.claude/worktrees/ticket-9-result"),
        reviewRoot: () => Promise.resolve("/repo"),
      },
    } as CommandContext;
    expect(await startReviewAtOpen(context, URL)).toBeUndefined();
    expect(f.run).toHaveBeenCalledExactlyOnceWith(
      "sh",
      [
        "-c",
        "mkdir -p .kore/state && exec node skills/bin/harness.mjs review run 9 >> .kore/state/review-at-open-9.log 2>&1",
      ],
      { cwd: "/repo", detached: true },
    );
  });
});

describe("pr open starts no review when it should not", () => {
  it("starts none with the flag off", async () => {
    flag(false);
    const f = fixture({});
    expect(await startReviewAtOpen(f.context, URL)).toBeUndefined();
    expect(f.run).not.toHaveBeenCalled();
  });

  it("starts none with the flag absent from the overlay", async () => {
    flag(undefined);
    const f = fixture({});
    await startReviewAtOpen(f.context, URL);
    expect(f.run).not.toHaveBeenCalled();
  });

  it("starts none with no local environment", async () => {
    vi.mocked(environments).mockResolvedValue(["vps"]);
    const f = fixture({});
    await startReviewAtOpen(f.context, URL);
    expect(f.run).not.toHaveBeenCalled();
  });

  it("starts none when gh printed no pull request URL", async () => {
    flag(true);
    const f = fixture({});
    expect(await startReviewAtOpen(f.context, "no url")).toBeUndefined();
    expect(f.run).not.toHaveBeenCalled();
  });

  it("returns the reason, and names review run as the fix, when the review fails to start", async () => {
    flag(true);
    const f = fixture({});
    f.run.mockResolvedValue({
      code: 127,
      stdout: "",
      stderr: "node: not found",
    });
    const warning = await startReviewAtOpen(f.context, URL);
    expect(warning).toContain("node: not found");
    expect(warning).toContain("harness review run 9");
  });

  it("returns the reason, and starts none, when the harness bundle is not built", async () => {
    flag(true);
    const f = fixture({});
    f.exists.mockResolvedValue(false);
    const warning = await startReviewAtOpen(f.context, URL);
    expect(warning).toContain("harness-build");
    expect(warning).toContain("harness review run 9");
    expect(f.run).not.toHaveBeenCalled();
  });

  it("rethrows an unexpected error rather than turning it into a warning", async () => {
    flag(true);
    const f = fixture({});
    f.run.mockRejectedValue(new TypeError("bug"));
    await expect(startReviewAtOpen(f.context, URL)).rejects.toThrow("bug");
  });

  it("returns the reason, and starts none, when the overlay is malformed", async () => {
    vi.mocked(environments).mockRejectedValue(new FlagError("bad overlay"));
    const f = fixture({});
    const warning = await startReviewAtOpen(f.context, URL);
    expect(warning).toContain("bad overlay");
    expect(warning).toContain("harness review run 9");
    expect(f.run).not.toHaveBeenCalled();
  });
});

describe("localFlagOn reads a named flag from the local overlay the way review-at-open is read", () => {
  it("is true only for the flag named, when the overlay has it on", async () => {
    vi.mocked(environments).mockResolvedValue(["local"]);
    vi.mocked(readOverlay).mockResolvedValue({
      environment: "local",
      path: "infra/environments/local/environment.yaml",
      text: "",
      features: { "review-delta": true, "review-at-open": false },
    });
    const { context } = fixture({});
    expect(await localFlagOn(context, "review-delta")).toBe(true);
    expect(await localFlagOn(context, "review-at-open")).toBe(false);
  });

  it("is false for a flag the overlay does not have, and with no local environment", async () => {
    flag(undefined);
    expect(await localFlagOn(fixture({}).context, "review-delta")).toBe(false);
    vi.mocked(environments).mockResolvedValue(["vps"]);
    expect(await localFlagOn(fixture({}).context, "review-delta")).toBe(false);
  });
});
