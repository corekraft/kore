import { expect, test } from "vitest";
import { databasePodLabel } from "./database-composition.js";

test("the database pod label is the cluster label that CloudNativePG puts on each database pod", () => {
  expect(databasePodLabel).toBe("cnpg.io/cluster");
});
