import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const definition = readFileSync(
  join(ROOT, ".claude/agents/product-lead.md"),
  "utf8",
);

describe("the product lead's flag rule (the owner keeps only money)", () => {
  it("makes a production activation a decision of the factory, with a recorded outcome and owner-main's yes recorded on the flag's ticket", () => {
    expect(definition).toContain(
      "A production activation is a decision of the factory.",
    );
    expect(definition).toContain(
      "The activation needs a recorded outcome and a yes of owner-main recorded on the ticket of the flag.",
    );
  });

  it("has the advisor or a challenged brief decide a production activation first", () => {
    expect(definition).toContain(
      "In a production environment, the advisor or a challenged brief must decide it first.",
    );
  });

  it("sends to the owner only what rule 5 sends and a change that costs money", () => {
    expect(definition).toContain(
      "Apart from what rule 5 sends to the owner, only a change that costs money goes to the owner",
    );
  });

  it("does not let the owner alone turn a flag on", () => {
    expect(definition).not.toContain("Only the owner turns a flag on");
  });

  it("never lets a merge, an approval or an easy rollback turn a flag on, local included", () => {
    expect(definition).toContain(
      "A merge, an approval or an easy rollback never turns a flag on, local included.",
    );
  });

  it("turns a flag on only through activation, after a recorded live proof in that environment", () => {
    expect(definition).toContain(
      "A flag goes on only through `harness flag activate`, after a recorded live proof for that flag in that environment.",
    );
  });

  it("keeps the irreversible-decision rule in force, so a flag that deletes data or cannot be undone is decided first", () => {
    expect(definition).toContain(
      "Rule 5 still holds: a flag that deletes stored data or cannot easily be undone goes there first.",
    );
  });
});

describe("the product lead's built-proven-live rule (rule 8)", () => {
  it("proves a capability only with a recorded kore-nonprod outcome", () => {
    expect(definition).toContain(
      "A capability is proven only with a recorded kore-nonprod outcome.",
    );
  });

  it("makes a capability live only when its flag is on for kore-prod", () => {
    expect(definition).toContain(
      "It is live only when its flag is on for kore-prod.",
    );
  });

  it("requires the go of owner-main for a live run on kore-nonprod", () => {
    expect(definition).toContain(
      "A live run on kore-nonprod needs the go of owner-main.",
    );
  });

  it("requires the owner for a direct action on kore-prod, including a read-only look", () => {
    expect(definition).toContain(
      "A direct action on kore-prod, also a read-only look, needs the owner.",
    );
  });

  it("requires the owner for a run that costs money", () => {
    expect(definition).toContain("A run that costs money needs the owner.");
  });

  it("keeps sign-in with the owner", () => {
    expect(definition).toContain("A sign-in stays with the owner.");
  });

  it("makes a live run on kore-local free only when the newest comment comes from the account that opened the issue", () => {
    expect(definition).toContain(
      "A live run on kore-local is free only when the newest comment of [Orders of owner-main that stop a live run on kore-local](https://github.com/corekraft/kore/issues/9634) comes from the account that opened the issue, starts with `sender: owner-main` and says FREE.",
    );
  });

  it("requires the newest comment to come from the account that opened the issue and start with sender: owner-main", () => {
    expect(definition).toContain(
      "comes from the account that opened the issue, starts with `sender: owner-main` and says FREE.",
    );
  });

  it("stops a live run on kore-local when the conditions are not met", () => {
    expect(definition).toContain("In each other case the run stops.");
  });

  it("requires owner-main to send orders about kore-local runs as messages that stay in force until ended", () => {
    expect(definition).toContain(
      "owner-main also sends each order to each lead as a message, and it stays in force until owner-main ends it.",
    );
  });

  it("no longer holds the broad statement that no live run can happen without the owner", () => {
    expect(definition).not.toContain("No live run without the owner");
  });

  it("does not use the phrase order list", () => {
    expect(definition).not.toContain("order list");
  });
});
