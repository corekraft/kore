import { beforeEach, describe, expect, it, vi } from "vitest";
import { scopeOf } from "./decision-answer-decide.js";
import { contextWith } from "./command-support.js";
import { ownerLogin } from "./poll-helpers.js";

vi.mock("../decision/index.js");
vi.mock("../ledger/index.js");
vi.mock("./decision-carry.js", () => ({ carriedOfPort: vi.fn() }));
vi.mock("./ledger-commands.js", () => ({ openLedger: vi.fn() }));
vi.mock("./poll-helpers.js", () => ({ ownerLogin: vi.fn() }));

const REPO = "corekraft/kore";
const OWNER = "corekraft-owner";

function context() {
  return contextWith({ runner: { run: vi.fn() } });
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("scopeOf pairs the repository with the owner login the harness reads", () => {
  it("returns the repository with the owner login ownerLogin gives for it", async () => {
    vi.mocked(ownerLogin).mockResolvedValue(OWNER);
    const ctx = context();

    expect(await scopeOf(ctx, REPO)).toEqual({
      value: { repo: REPO, owner: OWNER },
    });
    expect(ownerLogin).toHaveBeenCalledWith(ctx, REPO);
  });

  it("returns ownerLogin's error unchanged, so an unreadable owner login refuses", async () => {
    vi.mocked(ownerLogin).mockResolvedValue({
      error: "the harness config is not valid JSON",
    });

    expect(await scopeOf(context(), REPO)).toEqual({
      error: "the harness config is not valid JSON",
    });
  });
});
