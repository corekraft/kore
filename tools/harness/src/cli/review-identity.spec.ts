import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CliDeps } from "../runtime/index.js";
import { roleToken, roleTokensOn } from "../session/index.js";
import {
  REVIEWER_IDENTITY,
  reviewerIdentity,
  sessionReviewers,
} from "./review-identity.js";

vi.mock("../judge/index.js", () => {
  class ErrorStandIn extends Error {}
  return { JudgeError: ErrorStandIn };
});
vi.mock("../session/index.js", () => ({
  roleToken: vi.fn<(deps: unknown, role: string) => Promise<unknown>>(),
  roleTokensOn: vi.fn<(deps: unknown) => Promise<boolean>>(),
}));

const deps = {
  env: { PATH: "/bin", HOME: "/home/agent", GH_TOKEN: "owner-login" },
} as unknown as CliDeps;

beforeEach(() => {
  vi.resetAllMocks();
});

describe("reviewerIdentity posts a verdict as the Reviewer app when role tokens are on", () => {
  it("names the Reviewer app and sends its token, keeping the rest of the environment", async () => {
    vi.mocked(roleToken).mockResolvedValue({ token: "REVIEWER-TOKEN" });
    expect(await reviewerIdentity(deps)).toEqual({
      reviewers: [REVIEWER_IDENTITY],
      env: {
        PATH: "/bin",
        HOME: "/home/agent",
        GH_TOKEN: "REVIEWER-TOKEN",
      },
    });
  });

  it("asks for the token of the principles-review role, the one a spawned Reviewer runs as", async () => {
    vi.mocked(roleToken).mockResolvedValue({ token: "REVIEWER-TOKEN" });
    await reviewerIdentity(deps);
    expect(roleToken).toHaveBeenCalledExactlyOnceWith(
      deps,
      "principles-review",
    );
  });

  it("names the Reviewer app as kore-reviewer, the app a verdict must be posted by to count", () => {
    expect(REVIEWER_IDENTITY).toBe("app/kore-reviewer");
  });

  it("refuses with the token's own reason when the Reviewer token cannot be minted", async () => {
    vi.mocked(roleToken).mockResolvedValue({
      error:
        "Could not mint a kore-reviewer installation token. Check the App.",
    });
    await expect(reviewerIdentity(deps)).rejects.toThrow(
      "Could not mint a kore-reviewer installation token. Check the App.",
    );
  });
});

describe("reviewerIdentity names no Reviewer when role tokens are off", () => {
  it("leaves the verdict to post as the ambient login, with no token and no named Reviewer", async () => {
    vi.mocked(roleToken).mockResolvedValue(undefined);
    expect(await reviewerIdentity(deps)).toEqual({});
  });
});

describe("sessionReviewers names the Reviewer only for a Reviewer session with role tokens on", () => {
  const as = (role: string) =>
    ({ env: { KORE_ROLE: role } }) as unknown as CliDeps;

  it("names the Reviewer app for a Reviewer session, so its verdict posts past an owner verdict", async () => {
    vi.mocked(roleTokensOn).mockResolvedValue(true);
    expect(await sessionReviewers(as("principles-review"))).toEqual([
      REVIEWER_IDENTITY,
    ]);
  });

  it("gives a writer session no Reviewer name and makes no Reviewer token", async () => {
    vi.mocked(roleTokensOn).mockResolvedValue(true);
    expect(await sessionReviewers(as("writer"))).toBeUndefined();
    expect(roleToken).not.toHaveBeenCalled();
  });

  it("names no Reviewer for a Reviewer session when role tokens are off", async () => {
    vi.mocked(roleTokensOn).mockResolvedValue(false);
    expect(await sessionReviewers(as("principles-review"))).toBeUndefined();
  });
});
