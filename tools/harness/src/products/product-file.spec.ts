import { describe, expect, it } from "vitest";
import { ProductsError } from "./error.js";
import { readProductFiles } from "./product-file.js";

const VALID = [
  "---",
  "domains: [factory, harness]",
  "lane: undercurrent-lead",
  "---",
  "",
  "# Undercurrent products",
  "",
  "The products of the Undercurrent map.",
].join("\n");

function read(text: string, folder = "undercurrent") {
  return readProductFiles([{ folder, text }]);
}

describe("readProductFiles", () => {
  it("reads a valid PRODUCT.md into one record with the slug, name, domains and lane", () => {
    const records = readProductFiles([{ folder: "undercurrent", text: VALID }]);

    expect(records).toEqual([
      {
        slug: "undercurrent",
        name: "Undercurrent products",
        domains: ["factory", "harness"],
        lane: "undercurrent-lead",
      },
    ]);
  });

  it("reads a domains list written as one item on each line", () => {
    const text = [
      "---",
      "domains:",
      "  - factory",
      "  - harness",
      "lane: undercurrent-lead",
      "---",
      "# Undercurrent products",
    ].join("\n");

    expect(read(text)[0]?.domains).toEqual(["factory", "harness"]);
  });

  it("refuses a file with no front matter, and says what to add", () => {
    const text = "# Undercurrent products\n\nNo block here.";

    expect(() => read(text)).toThrow(ProductsError);
    expect(() => read(text)).toThrow(
      "docs/products/undercurrent/PRODUCT.md has no front matter. Add a block between two --- lines with the keys domains and lane.",
    );
  });

  it("refuses a file with no lane key, and names the key to add", () => {
    const text = [
      "---",
      "domains: [factory]",
      "---",
      "# Undercurrent products",
    ].join("\n");

    expect(() => read(text)).toThrow(
      "docs/products/undercurrent/PRODUCT.md has no lane key. Add lane: to the front matter.",
    );
  });

  it("refuses a file with no first heading after the front matter", () => {
    const text = [
      "---",
      "domains: [factory]",
      "lane: undercurrent-lead",
      "---",
      "The body has no heading, and a ## second level one does not count.",
      "## Second level",
    ].join("\n");

    expect(() => read(text)).toThrow(
      "docs/products/undercurrent/PRODUCT.md has no first heading. Add a line that starts with # after the front matter.",
    );
  });

  it("refuses a folder name that is not a valid product slug, and says how to rename it", () => {
    expect(() => read(VALID, "Under_current")).toThrow(
      "Under_current is not a valid product slug. Rename the folder to match ^[a-z][a-z0-9-]*$.",
    );
  });
});
