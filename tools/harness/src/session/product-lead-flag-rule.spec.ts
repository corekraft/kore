import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "../../../..");
const definition = readFileSync(
  join(ROOT, ".claude/agents/product-lead.md"),
  "utf8",
);

describe("the product lead's flag rule (the owner keeps only money)", () => {
  it("makes a production activation a decision of the factory, with a recorded outcome and owner-main's written yes", () => {
    expect(definition).toContain(
      "A production activation is a decision of the factory. It needs a recorded outcome and a written yes of owner-main.",
    );
  });

  it("sends only a change that costs money to the owner", () => {
    expect(definition).toContain(
      "Only a change that costs money goes to the owner",
    );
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
