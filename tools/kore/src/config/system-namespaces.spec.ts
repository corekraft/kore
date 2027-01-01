import { expect, test } from "vitest";
import { fixedSystemNamespaces } from "./system-namespaces.js";

test("the fixed system namespaces are the four namespaces that are always platform namespaces", () => {
  expect(fixedSystemNamespaces).toEqual([
    "kore-system",
    "kube-system",
    "kube-public",
    "kube-node-lease",
  ]);
});
