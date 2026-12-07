import { describe, expect, it } from "vitest";
import { judgeReadRule } from "./judge-read-rule.js";

describe("judgeReadRule", () => {
  it("tells the judge to read each pull request file at its head, through judge diff or git show of the head", () => {
    expect(judgeReadRule(7)).toBe(
      "Read each file of the pull request at its head, with `node skills/bin/harness.mjs judge diff 7` or `git show <head>:<path>` (head is the PR's headRefOid), never from a checkout: the main checkout can be behind the head.",
    );
  });
});
