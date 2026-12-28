import { afterEach, describe, expect, test, vi } from "vitest";
import { ProofCluster } from "./secrets-api-proof-cluster.live.js";
import {
  liveLockRefusal,
  preflight,
  unlabelledNamespaceRefusal,
} from "./secrets-api-proof-preflight.live.js";
import { fakeCluster } from "./secrets-api-proof-run-support.js";
import { proofNames } from "./secrets-api-proof.js";

const names = proofNames("0123456789ab");

afterEach(() => {
  vi.unstubAllEnvs();
});

function deletesOf(calls: readonly string[]): string[] {
  return calls.filter((call) => call.includes(" delete "));
}

describe("a second run clears what a stopped run left, under the live lock", () => {
  test("removes the labelled namespace and cluster role bindings of a stopped run, so the second run starts clean", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "1");
    const fake = fakeCluster({ namespace: "labelled", bindings: 1 });
    await preflight(new ProofCluster(fake.runner), names);
    expect(fake.namespace()).toBe("absent");
    expect(fake.bindings()).toBe(0);
    expect(deletesOf(fake.calls)).toEqual([
      "kubectl --context k3d-kore-local delete namespace secrets-api-proof --ignore-not-found --wait=true",
      "kubectl --context k3d-kore-local delete clusterrolebinding -l app.kubernetes.io/part-of=secrets-api-proof --ignore-not-found --wait=true",
    ]);
  });

  test("passes straight through when a stopped run left nothing, and deletes nothing", async () => {
    const fake = fakeCluster({});
    await expect(
      preflight(new ProofCluster(fake.runner), names),
    ).resolves.toBeUndefined();
    expect(deletesOf(fake.calls)).toEqual([]);
  });

  test("removes a labelled cluster role binding that a stopped run left without its namespace", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "1");
    const fake = fakeCluster({ bindings: 1 });
    await preflight(new ProofCluster(fake.runner), names);
    expect(fake.bindings()).toBe(0);
    expect(deletesOf(fake.calls)).toHaveLength(1);
    expect(deletesOf(fake.calls)[0]).toContain("delete clusterrolebinding -l");
  });
});

describe("a second run deletes nothing it may not", () => {
  test("refuses to clear a stopped run's objects without the live lock, and leaves them in place", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "");
    const fake = fakeCluster({ namespace: "labelled", bindings: 1 });
    await expect(
      preflight(new ProofCluster(fake.runner), names),
    ).rejects.toThrow(liveLockRefusal());
    expect(fake.namespace()).toBe("labelled");
    expect(fake.bindings()).toBe(1);
    expect(deletesOf(fake.calls)).toEqual([]);
  });

  test("refuses a namespace that carries no proof label, even under the live lock, and names the label", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "1");
    const fake = fakeCluster({ namespace: "unlabelled" });
    await expect(
      preflight(new ProofCluster(fake.runner), names),
    ).rejects.toThrow(unlabelledNamespaceRefusal(names));
    expect(fake.namespace()).toBe("unlabelled");
    expect(deletesOf(fake.calls)).toEqual([]);
  });
});
