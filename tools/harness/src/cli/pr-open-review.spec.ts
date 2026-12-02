import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  environments,
  FlagError,
  readOverlay,
  type Overlay,
} from "../flag/index.js";
import { startReviewAtOpen } from "./pr-open-review.js";
import { fixture, URL } from "./pr-open-support.js";

vi.mock("../flag/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../flag/index.js")>()),
  environments: vi.fn<() => Promise<string[]>>(),
  readOverlay: vi.fn<() => Promise<Overlay>>(),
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
      "node",
      ["skills/bin/harness.mjs", "review", "run", "9"],
      { cwd: "/repo", detached: true },
    );
  });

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

  it("returns the reason when the runner throws, never throwing itself", async () => {
    flag(true);
    const f = fixture({});
    f.run.mockRejectedValue(new Error("spawn failed"));
    const warning = await startReviewAtOpen(f.context, URL);
    expect(warning).toContain("spawn failed");
    expect(warning).toContain("harness review run 9");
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
