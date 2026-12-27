import { describe, expect, it } from "vitest";
import * as products from "./index.js";

describe("the products domain's public surface", () => {
  it("exposes the table parsers, the planner, the audits, the exempt list, the gh adapters and the error class the CLI uses", () => {
    expect(Object.keys(products).sort()).toEqual([
      "EXEMPT_KINDS",
      "LIST_LIMIT",
      "PRODUCT_KINDS",
      "PRODUCT_LABEL_COLOR",
      "ProductsError",
      "applyLabelPlan",
      "auditPrPaths",
      "auditProductLabels",
      "linkedIssuesOf",
      "ownersFrom",
      "parseCrossDomainTable",
      "parseExemptTable",
      "parseProductTable",
      "planProductLabels",
      "productLabel",
      "readCharters",
      "readIssueLabels",
      "readOpenIssues",
      "readProductFiles",
      "readProductState",
      "readPullRequest",
      "renderProductTable",
    ]);
  });

  it("names a product's label as product-<slug>, the one label a product carries", () => {
    expect(products.productLabel("images")).toBe("product-images");
  });
});
