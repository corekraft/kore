import { expect, test } from "vitest";
import { isServiceSlo } from "./service-slo-values.js";

const slo = {
  objective: 99.9,
  errorQuery: "errors",
  totalQuery: "total",
};

test("a spec's slo is read only when it has an objective and both queries", () => {
  expect(isServiceSlo(slo)).toBe(true);
  expect(isServiceSlo({ objective: 99.9, totalQuery: "total" })).toBe(false);
  expect(isServiceSlo(undefined)).toBe(false);
});
