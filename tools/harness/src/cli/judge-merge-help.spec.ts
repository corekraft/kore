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
