import { beforeEach, describe, expect, it, vi } from "vitest";
import { ghJson } from "../ledger/index.js";
import { contextWith } from "./command-support.js";
import { repoName } from "./decision-answer-decide.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");

const VIEW = ["repo", "view", "--json", "nameWithOwner"];

function context() {
  const runner = { run: vi.fn() };
  return contextWith({ runner, env: { KORE_ROLE: "lead" } });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("repoName reads the repository's name from gh's repo view", () => {
  it("returns the name gh reports, and asks gh for the repo view with its name field", async () => {
    vi.mocked(ghJson).mockResolvedValueOnce({
      nameWithOwner: "corekraft/kore",
    });
    const ctx = context();

    const name = await repoName(ctx);

    expect(ghJson).toHaveBeenCalledWith(ctx.deps.runner, "repo view", VIEW);
    expect(name).toEqual({ value: "corekraft/kore" });
  });

  it("returns gh's error when the read fails, so the command stops before it reads anything else", async () => {
    vi.mocked(ghJson).mockResolvedValueOnce(
      "gh repo view failed: not logged in. Check `gh auth status`, then rerun.",
    );
    const ctx = context();

    const name = await repoName(ctx);

    expect(name).toEqual({
      error:
        "gh repo view failed: not logged in. Check `gh auth status`, then rerun.",
    });
  });
});
