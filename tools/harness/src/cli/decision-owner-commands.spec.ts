import { describe, expect, it, vi } from "vitest";
import { ownerCommands } from "./decision-owner-commands.js";

// The unit is the merge of the two command groups, so each group is mocked: its commands keep their
// summaries (primitives are kept) and their run functions are not the real ones (ADR 0098).
vi.mock("./decision-answer-commands.js");
vi.mock("./decision-ask-commands.js");
vi.mock("./decision-inbox-commands.js");
vi.mock("./decision-post-commands.js");
vi.mock("./decision-two-way-digest-commands.js");

describe("the owner-facing decision commands", () => {
  it("offers answer, approve-all, ask, default, inbox, post, post-reading and two-way-digest, and nothing else: decision digest is removed (#1787), post files a brief (#2251), post-reading posts a reading on a decision's issue (#2259), two-way-digest lists the window (#2261), answer closes a decision on approve or option X (#2256), approve-all approves the decisions an untagged approve all listed (#2260), inbox writes the inbox and the digest into #1923 (#2262), and default takes the due defaults (#2264)", () => {
    expect(Object.keys(ownerCommands).sort()).toEqual([
      "answer",
      "approve-all",
      "ask",
      "default",
      "inbox",
      "post",
      "post-reading",
      "two-way-digest",
    ]);
  });

  it("gives each command a summary the usage text prints", () => {
    for (const command of Object.values(ownerCommands)) {
      expect(command.summary).toMatch(/^[a-z]/);
    }
  });
});
