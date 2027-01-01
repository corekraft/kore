import { describe, expect, it } from "vitest";
import { actionsRunOf } from "./run-facts.js";

const ACTIONS_ENV = {
  GITHUB_SERVER_URL: "https://github.com",
  GITHUB_REPOSITORY: "corekraft/kore",
  GITHUB_RUN_ID: "4242",
};

describe("actionsRunOf reads the Actions run facts from the environment", () => {
  it("marks a run on the main branch as started from main", () => {
    expect(
      actionsRunOf({ ...ACTIONS_ENV, GITHUB_REF: "refs/heads/main" })
        ?.startedFromMain,
    ).toBe(true);
  });

  it("does not mark a run with an unknown ref as started from main", () => {
    expect(actionsRunOf(ACTIONS_ENV)?.startedFromMain).toBe(false);
  });

  it("does not mark a run on another branch as started from main", () => {
    expect(
      actionsRunOf({ ...ACTIONS_ENV, GITHUB_REF: "refs/heads/ticket-9895" })
        ?.startedFromMain,
    ).toBe(false);
  });

  it("does not mark a run whose ref is a branch name without the full ref as started from main", () => {
    expect(
      actionsRunOf({ ...ACTIONS_ENV, GITHUB_REF_NAME: "main" })
        ?.startedFromMain,
    ).toBe(false);
  });
});
