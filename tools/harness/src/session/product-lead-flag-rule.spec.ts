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
