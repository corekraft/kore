import { describe, expect, it, vi } from "vitest";
import { ownerCommands } from "./decision-owner-commands.js";

// The unit is the merge of the two command groups, so each group is mocked: its commands keep their
// summaries (primitives are kept) and their run functions are not the real ones (ADR 0098).
vi.mock("./decision-ask-commands.js");
vi.mock("./decision-post-commands.js");

describe("the owner-facing decision commands", () => {
  it("offers ask and post, and nothing else: decision digest is removed (#1787), and post files a brief (#2251)", () => {
    expect(Object.keys(ownerCommands).sort()).toEqual(["ask", "post"]);
  });

  it("gives each command a summary the usage text prints", () => {
    for (const command of Object.values(ownerCommands)) {
      expect(command.summary).toMatch(/^[a-z]/);
    }
  });
});
