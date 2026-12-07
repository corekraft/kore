import { describe, expect, it } from "vitest";
import { approveHelp } from "./judge-approve-help.js";

describe("the judge approve help record", () => {
  it("describes its two flags, the reviewer logins and the repository, and no other", () => {
    expect(Object.keys(approveHelp.flags)).toEqual(["reviewer", "repo"]);
    expect(approveHelp.flags["reviewer"]).toContain("reviewerLogins");
    expect(approveHelp.flags["repo"]).toContain("owner/name");
  });

  it("gives exit codes 0, 1 and 2, in order", () => {
    expect(approveHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
  });

  it("says the approval is posted unless this identity's judge approval is newer than each send-back", () => {
    expect(approveHelp.effects.kind).toBe("mutates");
    expect(approveHelp.effects.detail).toContain(
      "posts one approving review on the PR",
    );
    expect(approveHelp.effects.detail).toContain(
      "unless this identity's judge approval of the verified head is newer than each send-back of that head",
    );
  });

  it("gives only examples that run the approve command itself", () => {
    const others = approveHelp.examples
      .map((example) => example.command)
      .filter((command) => !command.startsWith("harness judge approve "));
    expect(others).toEqual([]);
  });
});
