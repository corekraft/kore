import { expect, test } from "vitest";
import { namespacedEntry } from "./features.js";

test("reads the namespace and the resource of a readiness entry, and nothing from a plain one", () => {
  expect(namespacedEntry("workers:deployment/pool")).toEqual({
    namespace: "workers",
    resource: "deployment/pool",
  });
  expect(namespacedEntry("deployment/pool")).toBeUndefined();
  expect(namespacedEntry("clusterrole/system:reader")).toBeUndefined();
});
