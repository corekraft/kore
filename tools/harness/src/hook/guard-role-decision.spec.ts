import { describe, expect, it } from "vitest";
import { harnessAllowed } from "./guard-role-writes.js";

// The decision-brief roles (researcher, challenger) post through `harness decision post`
// (#2251). Their list names the two words, so the operand, brief or verdict, is read by the
// command and not by the guard: the guard allows the posting command and no other decision command.
const DECISION_POSTS = ["decision post"];
const bundle = (...words: string[]) => ["skills/bin/harness.mjs", ...words];

describe("harnessAllowed: the decision posting command for the decision-brief roles", () => {
  it("allows decision post with its operand brief", () => {
    expect(
      harnessAllowed(
        "node",
        bundle("decision", "post", "brief"),
        DECISION_POSTS,
      ),
    ).toBe(true);
  });

  it("refuses the other decision commands, which the decision roles are not given", () => {
    expect(
      harnessAllowed("node", bundle("decision", "make"), DECISION_POSTS),
    ).toBe(false);
    expect(
      harnessAllowed("node", bundle("decision", "ask"), DECISION_POSTS),
    ).toBe(false);
  });

  it("refuses decision post with --ledger, which would name a file to append to", () => {
    expect(
      harnessAllowed(
        "node",
        bundle("decision", "post", "brief", "--ledger=x"),
        DECISION_POSTS,
      ),
    ).toBe(false);
  });
});
