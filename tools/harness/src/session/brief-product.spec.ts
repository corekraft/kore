import { describe, expect, it } from "vitest";
import { buildBrief, type ProductBrief } from "./brief.js";

// The product section of an on-demand role's brief (plan 18 Step 6, #2352): the domain documents of the product its
// item carries, or the reason none can be named. The role is a researcher, so the brief ends with the read-only finish.
const input = {
  task: "Decide the question.",
  name: "backup-researcher",
  role: "researcher",
} as const;

const BACKUP: ProductBrief = {
  kind: "documents",
  product: "backup",
  files: [
    "docs/domains/backup/CAPABILITIES.md",
    "docs/domains/backup/CHARTER.md",
    "docs/domains/backup/GLOSSARY.md",
  ],
};

describe("buildBrief: the product's domain documents", () => {
  it("names the product and each of its domain documents, after the session name", () => {
    const brief = buildBrief({ ...input, product: BACKUP });
    expect(brief).toContain(
      [
        "Product: backup. Read its domain documents before you start:",
        "- docs/domains/backup/CAPABILITIES.md",
        "- docs/domains/backup/CHARTER.md",
        "- docs/domains/backup/GLOSSARY.md",
      ].join("\n"),
    );
    expect(brief.indexOf("Product: backup")).toBeGreaterThan(
      brief.indexOf("your session name is backup-researcher"),
    );
  });

  it("names no domain document, and no product, when the item carries none", () => {
    const brief = buildBrief(input);
    expect(brief).not.toContain("Product");
    expect(brief).not.toContain("docs/domains/");
  });

  it("says GitHub could not say which product the item is, and names no document", () => {
    const brief = buildBrief({ ...input, product: { kind: "unread" } });
    expect(brief).toContain(
      "GitHub could not say which product this item belongs to, so no domain documents are named.",
    );
    expect(brief).not.toContain("Read its domain documents");
  });
});
