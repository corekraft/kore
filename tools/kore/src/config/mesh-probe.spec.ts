import { expect, test } from "vitest";
import { meshProbeCIDR } from "./mesh-probe.js";

test("the mesh probe address is the source address of the health probes of the mesh, as a single host route", () => {
  expect(meshProbeCIDR).toBe("169.254.7.127/32");
});
