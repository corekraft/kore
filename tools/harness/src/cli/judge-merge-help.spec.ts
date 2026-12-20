import { describe, expect, it } from "vitest";
import { SEND_BACK_CATEGORIES } from "../ledger/index.js";
import { mergeHelp } from "./judge-merge-help.js";
import { sendBackHelp } from "./judge-send-back-commands.js";

describe("the judge merge help record", () => {
  it("describes its reviewer and repo flags in one line each, and no other", () => {
    expect(Object.keys(mergeHelp.flags)).toEqual(["reviewer", "repo"]);
    const multiLine = Object.entries(mergeHelp.flags)
      .filter(([, text]) => text.trim() === "" || text.includes("\n"))
      .map(([name]) => name);
    expect(multiLine).toEqual([]);
  });

  it("gives exit codes 0, 1 and 2, in order", () => {
    expect(mergeHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
  });

  it("says the merge mutates GitHub, and that a failing audit gate never blocks it", () => {
    expect(mergeHelp.effects.kind).toBe("mutates");
    expect(mergeHelp.effects.detail).toContain(
      "squash-merges the PR on GitHub",
    );
    expect(mergeHelp.purpose).toContain(
      "A failing audit gate is logged and never blocks the merge.",
    );
  });

  it("points an app pull request's send-back at the same --repo", () => {
    expect(mergeHelp.whenNot).toContain(
      "pass the same --repo to judge send-back",
    );
    expect(mergeHelp.whenNot).toContain(
      "fix what is reported in that repository",
    );
    expect(mergeHelp.whenNot).toContain("rerun judge merge with --repo");
  });

  it("gives only examples that run the merge command itself", () => {
    const others = mergeHelp.examples
      .map((example) => example.command)
      .filter((command) => !command.startsWith("harness judge merge "));
    expect(others).toEqual([]);
  });
});

describe("the judge send-back help record", () => {
  it("describes the reason, its file, the category and the repository flags, and no other", () => {
    expect(Object.keys(sendBackHelp.flags)).toEqual([
      "reason",
      "reason-file",
      "category",
      "repo",
    ]);
  });

  it("names every send-back category the ledger accepts", () => {
    const category = sendBackHelp.flags["category"] ?? "";
    const missing = SEND_BACK_CATEGORIES.filter(
      (name) => !category.includes(name),
    );
    expect(missing).toEqual([]);
  });

  it("lists the send-back categories in the category flag, in the ledger's order", () => {
    expect(sendBackHelp.flags["category"]).toBe(
      `The category the send-back counts under, one of: ${SEND_BACK_CATEGORIES.join(", ")}.`,
    );
  });

  it("gives exit codes 0, 1 and 2, in order", () => {
    expect(sendBackHelp.exits.map((exit) => exit.code)).toEqual([0, 1, 2]);
  });

  it("says the send-back event is recorded for origin only, in its purpose and at exit 0", () => {
    expect(sendBackHelp.purpose).toContain(
      "records a send-back event with its category at the shared ledger, for origin only.",
    );
    expect(sendBackHelp.exits.find((exit) => exit.code === 0)?.meaning).toBe(
      "the reason is on the PR, and the send-back is recorded for origin only",
    );
  });

  it("says it posts a comment and records an event, and never merges or approves", () => {
    expect(sendBackHelp.effects.kind).toBe("mutates");
    expect(sendBackHelp.effects.detail).toContain(
      "nothing is merged or approved",
    );
  });

  it("says a repeated reason is posted again only when a newer approval exists", () => {
    expect(sendBackHelp.effects.detail).toContain(
      "unless the same reason is already on that head and no approval of that head is newer than it; when a newer approval exists, it posts again",
    );
  });
});

describe("harness judge merge exit code 1 names the refusals it can give", () => {
  it("names no approval, a standing send-back, and unreadable reviews or comments", () => {
    const meaning =
      mergeHelp.exits.find((exit) => exit.code === 1)?.meaning ?? "";
    expect(meaning).toContain("no judge or owner approval on the head");
    expect(meaning).toContain("a judge send-back that stands");
    expect(meaning).toContain("reviews or comments that cannot be read");
  });
});

describe("the judge merge help record on verdict-carry", () => {
  it("says what the flag changes when it is on: an approval and a send-back carry to the head, and the approval names where it came from", () => {
    expect(mergeHelp.purpose).toContain(
      "With the verdict-carry flag on in the local overlay, a judge approval given on an earlier head carries onto the current head, and so does a judge send-back of an earlier head",
    );
    expect(mergeHelp.purpose).toContain(
      "the approval then names the head it carried from",
    );
    expect(mergeHelp.purpose).toContain(
      "a send-back still stands on the head it carried to",
    );
  });

  it("says what the flag changes when it is off: nothing moves, and each carry is reported as would carry", () => {
    expect(mergeHelp.purpose).toContain("With the flag off, nothing moves");
    expect(mergeHelp.purpose).toContain("would carry");
  });

  it("says a bare owner review never carries", () => {
    expect(mergeHelp.purpose).toContain("A bare owner review never carries.");
  });

  it("says each carry prints as a carry line, and under --json as carries", () => {
    expect(mergeHelp.purpose).toContain("prints each carry as a carry line");
    expect(mergeHelp.purpose).toContain("under --json as carries");
  });

  it("says the carry reads gh and git in both flag states", () => {
    expect(mergeHelp.effects.detail).toContain(
      "reads the carries in both verdict-carry states, with gh and git",
    );
  });
});

describe("the judge send-back help record on verdict-carry", () => {
  it("says a carried approval counts for the repeat check when the flag is on", () => {
    expect(sendBackHelp.effects.detail).toContain(
      "With the verdict-carry flag on in the local overlay, an approval carried onto that head counts as one on it",
    );
  });

  it("says each carry prints as a carry line, and under --json as carries", () => {
    expect(sendBackHelp.purpose).toContain("prints each carry as a carry line");
    expect(sendBackHelp.purpose).toContain("under --json as carries");
  });

  it("names the reviews and comments read on every send-back, not only a repeated one", () => {
    const meaning =
      sendBackHelp.exits.find((exit) => exit.code === 1)?.meaning ?? "";
    expect(meaning).toContain("the reviews and comments cannot be read");
    expect(meaning).not.toContain("on a repeated reason");
  });
});

describe("the judge merge help record on a release pull request", () => {
  it("names the flag, the label it holds off and where the recovery steps are", () => {
    expect(mergeHelp.purpose).toContain("judge-release-proof");
    expect(mergeHelp.purpose).toContain("autorelease: pending");
    expect(mergeHelp.purpose).toContain(
      "docs/domains/factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md",
    );
    expect(mergeHelp.effects.detail).toContain("autorelease: pending");
  });
});
