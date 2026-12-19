import { expect, test } from "vitest";
import { acceptsKind, type ProductDeclaration } from "./model.js";

const flags: ProductDeclaration = {
  product: "flags",
  intake: "pushed",
  kinds: ["service"],
};

test("accepts a service on a product that declares the service kind", () => {
  expect(acceptsKind(flags, "service")).toBe(true);
});

test("refuses an agent on a product that declares only the service kind", () => {
  expect(acceptsKind(flags, "agent")).toBe(false);
});

test("refuses a person on a product that declares only the service kind", () => {
  expect(acceptsKind(flags, "person")).toBe(false);
});
