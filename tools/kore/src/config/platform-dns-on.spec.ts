import { expect, test, vi } from "vitest";
import { componentGatedOff, platformDnsOn } from "./features.js";

vi.mock("./order.js");

test("a component its environment leaves out is gated off, with no flag on the component", () => {
  const leftOut = { componentsOff: ["kore-platform-dns"] };
  expect(componentGatedOff(leftOut, { name: "kore-platform-dns" })).toBe(true);
  expect(componentGatedOff({}, { name: "kore-platform-dns" })).toBe(false);
});

test("the platform DNS is on in every environment that does not leave its component out", () => {
  expect(platformDnsOn({})).toBe(true);
  expect(platformDnsOn({ componentsOff: ["kore-platform-dns"] })).toBe(false);
});
