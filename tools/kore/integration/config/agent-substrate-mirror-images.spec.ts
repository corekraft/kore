import { expect, test } from "vitest";
import {
  approvedImageList,
  loadRepository,
} from "../../src/config/index.js";

const parts = [
  "substrate-ateapi",
  "substrate-atecontroller",
  "substrate-atelet",
  "substrate-atenet",
  "substrate-ateworker-gvisor",
  "substrate-database",
  "substrate-envoy-dataplane",
  "substrate-golden-store",
  "substrate-objectstore-plugin",
  "substrate-podcertcontroller",
  "substrate-pools-node",
];
test("the release copies each image of Agent Substrate to the mirror", async () => {
  const approved = approvedImageList(await loadRepository("nonprod"))
    .map((entry) => entry.name)
    .filter((name) => name.startsWith("substrate-"));

  expect(approved.sort()).toEqual(parts);
});
