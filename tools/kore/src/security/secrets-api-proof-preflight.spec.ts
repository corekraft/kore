import { afterEach, describe, expect, test, vi } from "vitest";
import { ProofCluster } from "./secrets-api-proof-cluster.live.js";
import {
  existingNamespaceRefusal,
  liveLockRefusal,
  preflight,
  unlabelledNamespaceRefusal,
} from "./secrets-api-proof-preflight.live.js";
import { fakeCluster } from "./secrets-api-proof-run-support.js";
import { proofNames } from "./secrets-api-proof.js";

const names = proofNames("0123456789ab");
const oldRun = "aaaa0001";
const oldFolder = `secrets-api-proof-${oldRun}`;
const oldNamespace = "secrets-api-proof";
const privateKey = ["-----BEGIN", "PRIVATE", "KEY-----"].join(" ");
const token = ["hvs", "made", "up"].join(".");

const oldRunLeftovers = {
  hostImages: [`kore-proof/secrets-api:${oldRun}`, "kore/other:1"],
  nodeImages: [
    `docker.io/kore-proof/secrets-api:${oldRun}`,
    "docker.io/kore/other:1",
  ],
  runFolders: {
    [oldFolder]: {
      "build.tmp": privateKey,
      "keys.txt": token,
      "result.png": "a picture",
      [`${oldFolder}.json`]: "{}",
      "values.json": '{"flag":"on"}',
    },
  },
};

afterEach(() => {
  vi.unstubAllEnvs();
});

function deletesOf(calls: readonly string[]): string[] {
  return calls.filter((call) => call.includes(" delete "));
}

describe("a second run clears what a stopped run left, under the live lock", () => {
  test("refuses a leftover labelled namespace even under the live lock, removes nothing and changes nothing", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "1");
    const fake = fakeCluster({
      ...oldRunLeftovers,
      namespace: "labelled",
      bindings: 1,
    });
    await expect(
      preflight(new ProofCluster(fake.runner), names, fake.clean),
    ).rejects.toThrow(existingNamespaceRefusal(names));
    expect(fake.namespace()).toBe("labelled");
    expect(fake.bindings()).toBe(1);
    expect(fake.hostImages()).toHaveLength(2);
    expect(fake.nodeImages()).toHaveLength(2);
    expect(fake.filePaths()).toHaveLength(5);
    expect(deletesOf(fake.calls)).toEqual([]);
  });

  test("passes straight through when a stopped run left nothing, and deletes nothing", async () => {
    const fake = fakeCluster({});
    await expect(
      preflight(new ProofCluster(fake.runner), names, fake.clean),
    ).resolves.toBeUndefined();
    expect(deletesOf(fake.calls)).toEqual([]);
  });

  test("passes when only the old fixed namespace stands, and deletes nothing there", async () => {
    const fake = fakeCluster({ oldNamespace: "labelled" });
    await expect(
      preflight(new ProofCluster(fake.runner), names, fake.clean),
    ).resolves.toBeUndefined();
    expect(deletesOf(fake.calls)).toEqual([]);
    expect(
      fake.calls.some(
        (line) =>
          line.includes(oldNamespace) && !line.includes(names.namespace),
      ),
    ).toBe(false);
  });

  test("removes a labelled cluster role binding that a stopped run left without its namespace", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "1");
    const fake = fakeCluster({ bindings: 1 });
    await preflight(new ProofCluster(fake.runner), names, fake.clean);
    expect(fake.bindings()).toBe(0);
    expect(deletesOf(fake.calls)).toHaveLength(1);
    expect(deletesOf(fake.calls)[0]).toContain("delete clusterrolebinding -l");
  });

  test("removes the old host and node images of the proof's repository, and the run files that hold a key or a token, and keeps the rest", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "1");
    const fake = fakeCluster(oldRunLeftovers);
    await preflight(new ProofCluster(fake.runner), names, fake.clean);
    expect(fake.hostImages()).toEqual(["kore/other:1"]);
    expect(fake.nodeImages()).toEqual(["docker.io/kore/other:1"]);
    expect(fake.filePaths().sort()).toEqual(
      [
        `${oldFolder}/${oldFolder}.json`,
        `${oldFolder}/result.png`,
        `${oldFolder}/values.json`,
      ].sort(),
    );
  });
});

describe("a second run deletes nothing it may not", () => {
  test("refuses to clear a stopped run's objects without the live lock, and leaves them in place", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "");
    const fake = fakeCluster({ bindings: 1 });
    await expect(
      preflight(new ProofCluster(fake.runner), names, fake.clean),
    ).rejects.toThrow(liveLockRefusal());
    expect(fake.bindings()).toBe(1);
    expect(deletesOf(fake.calls)).toEqual([]);
  });

  test("refuses old images and run files without the live lock, and removes none of them", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "");
    const fake = fakeCluster(oldRunLeftovers);
    await expect(
      preflight(new ProofCluster(fake.runner), names, fake.clean),
    ).rejects.toThrow(liveLockRefusal());
    expect(fake.hostImages()).toHaveLength(2);
    expect(fake.nodeImages()).toHaveLength(2);
    expect(fake.filePaths()).toHaveLength(5);
    expect(deletesOf(fake.calls)).toEqual([]);
  });

  test("refuses a namespace that carries no proof label, even under the live lock, and names the label", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "1");
    const fake = fakeCluster({ namespace: "unlabelled" });
    await expect(
      preflight(new ProofCluster(fake.runner), names, fake.clean),
    ).rejects.toThrow(unlabelledNamespaceRefusal(names));
    expect(fake.namespace()).toBe("unlabelled");
    expect(deletesOf(fake.calls)).toEqual([]);
  });

  test("refuses a leftover labelled namespace under the live lock, and names no namespace delete", async () => {
    vi.stubEnv("KORE_RUN_LIVE", "1");
    const fake = fakeCluster({ namespace: "labelled" });
    const message = await preflight(
      new ProofCluster(fake.runner),
      names,
      fake.clean,
    ).then(
      () => "",
      (error: unknown) =>
        error instanceof Error ? error.message : String(error),
    );
    expect(message).toMatch(/ask the lead/i);
    expect(message).not.toMatch(/delete namespace/i);
    expect(message).not.toMatch(/delete it/i);
  });
});
