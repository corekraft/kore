import { describe, expect, it } from "vitest";
import { resumeCommand } from "./verdict-ports.js";

// resumeCommand names the command a failed verdict post is resumed with: the same verdict, given again (#2254).

describe("resumeCommand", () => {
  it("names decision post verdict for the brief's issue, so a rerun records only what a failed run left out", () => {
    expect(resumeCommand(2241)).toBe(
      "`harness decision post verdict --issue 2241`",
    );
  });
});
