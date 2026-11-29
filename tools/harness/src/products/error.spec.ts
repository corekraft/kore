import { describe, expect, it } from "vitest";
import { ProductsError } from "./error.js";

describe("ProductsError", () => {
  it("is an Error that keeps the message the caller reads", () => {
    const error = new ProductsError("--repo is missing");
    expect(error).toBeInstanceOf(Error);
    expect(error.message).toBe("--repo is missing");
  });

  it("is told apart from a plain Error, so a caller can catch only product failures", () => {
    expect(new Error("unrelated")).not.toBeInstanceOf(ProductsError);
  });
});
