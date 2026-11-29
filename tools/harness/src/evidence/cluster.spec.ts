import { describe, expect, it } from "vitest";
import { reachesCluster } from "./cluster.js";

describe("reachesCluster names a command that reaches a cluster", () => {
  it.each([
    "kubectl get pods",
    "helm upgrade kore ./chart",
    "k3d cluster create kore",
    "tofu apply",
    "kind create cluster",
    "kore local up",
    "kore local status",
    "npm --prefix tools/harness run test && kubectl get ns",
    "env KUBECONFIG=x kubectl get pods",
    "bash -c 'kubectl get pods'",
  ])("refuses %s", (command) => {
    expect(reachesCluster(command)).toBe(true);
  });

  it.each([
    "npm --prefix tools/harness exec vitest run src/evidence/cluster.spec.ts",
    "node skills/bin/harness.mjs pr check 5",
    "grep kubectl tools/harness/src/hook/guard-commands.ts",
    "git status --short",
    "kore-docs check",
  ])("allows %s", (command) => {
    expect(reachesCluster(command)).toBe(false);
  });
});
