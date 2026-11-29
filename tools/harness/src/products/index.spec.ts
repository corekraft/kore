import { describe, expect, it } from "vitest";
import * as products from "./index.js";

describe("the products domain's public surface", () => {
  it("exposes the table parser, the planner, the gh adapter and the error class the CLI uses", () => {
    expect(Object.keys(products).sort()).toEqual([
      "LIST_LIMIT",
      "PRODUCT_KINDS",
      "PRODUCT_LABEL_COLOR",
      "ProductsError",
      "applyLabelPlan",
      "parseProductTable",
      "planProductLabels",
      "productLabel",
      "readProductState",
    ]);
  });

  it("names a product's label as product-<slug>, the one label a product carries", () => {
    expect(products.productLabel("images")).toBe("product-images");
  });
});
