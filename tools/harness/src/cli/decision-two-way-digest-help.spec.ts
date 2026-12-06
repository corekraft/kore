import { describe, expect, it } from "vitest";
import { twoWayDigestHelp } from "./decision-two-way-digest-help.js";

describe("the decision two-way-digest help record", () => {
  it("states its purpose, when and whenNot as text", () => {
    expect(twoWayDigestHelp.purpose.trim()).not.toBe("");
    expect(twoWayDigestHelp.when.trim()).not.toBe("");
    expect(twoWayDigestHelp.whenNot.trim()).not.toBe("");
  });

  it("says the command is read-only and writes nothing", () => {
    expect(twoWayDigestHelp.purpose).toMatch(/Read-only/);
    expect(twoWayDigestHelp.effects.kind).toBe("read-only");
  });

  it("describes its --since flag as required and a real YYYY-MM-DD day", () => {
    expect(twoWayDigestHelp.flags["since"]).toMatch(/YYYY-MM-DD/);
    expect(twoWayDigestHelp.flags["since"]).toMatch(/Required/);
  });

  it("gives examples that start with harness decision two-way-digest and say what they show", () => {
    expect(twoWayDigestHelp.examples.length).toBeGreaterThan(0);
    for (const example of twoWayDigestHelp.examples) {
      expect(
        example.command.startsWith("harness decision two-way-digest "),
      ).toBe(true);
      expect(example.shows.trim()).not.toBe("");
    }
  });

  it("says the status of every merge without the owner's approval is read in batches of 50 merged heads, whether or not it has a link", () => {
    expect(twoWayDigestHelp.purpose).toContain(
      "Each merge the owner did not approve has its kore/evidence status read on its merged head, whether or not it has a link, in batches of 50 merged heads through one read-only gh api graphql query per batch.",
    );
    expect(twoWayDigestHelp.purpose).not.toContain(
      "A merge with no link has one status read",
    );
  });

  it("says the evidence link needs an Evidence section in the body and a successful status on the merged head", () => {
    expect(twoWayDigestHelp.purpose).toContain(
      "when its body has an Evidence section and its kore/evidence status on the merged head succeeded, else none recorded",
    );
  });

  it("says a missing evidence link is left out of the --json object, with evidenceReason saying why, and never printed as undefined", () => {
    const json = twoWayDigestHelp.examples.find((example) =>
      example.command.endsWith("--json"),
    );
    expect(json?.shows).toContain(
      "when there is no link the evidence key is left out and evidenceReason says why",
    );
    expect(json?.shows).not.toContain("undefined");
  });

  it("lists exits 0, 1 and 2, each code once, with a meaning", () => {
    const codes = twoWayDigestHelp.exits.map((exit) => exit.code);
    expect(codes).toEqual([0, 1, 2]);
    for (const exit of twoWayDigestHelp.exits) {
      expect(exit.meaning.trim()).not.toBe("");
    }
  });

  it("says exit 1 also refuses a commit listing that reaches its bound, and names --since", () => {
    const refused = twoWayDigestHelp.exits.find((exit) => exit.code === 1);
    expect(refused?.meaning).toMatch(/commits on main/);
    expect(refused?.meaning).toMatch(/pass a later --since/);
  });
});

describe("the decision two-way-digest help record: batched status reads", () => {
  it("says a refused status read names the first pull request of its batch, not the merge it was reading", () => {
    expect(twoWayDigestHelp.purpose).toContain(
      "A refused read stops the digest and names the first pull request of its batch.",
    );
    expect(twoWayDigestHelp.purpose).not.toContain(
      "A refused read stops the digest and names the pull request.",
    );
  });

  it("says the effects read the statuses in batches of 50 through one GraphQL query each, not one gh api call per merge", () => {
    expect(twoWayDigestHelp.effects.detail).toContain(
      "in batches of 50 merged heads, through one read-only gh api graphql query per batch",
    );
    expect(twoWayDigestHelp.effects.detail).not.toContain(
      "one read-only gh api call each",
    );
  });
});
