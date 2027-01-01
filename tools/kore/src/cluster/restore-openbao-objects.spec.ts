import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { OpenBaoRefusedError } from "./backup-openbao-manifest.js";
import {
  kubectlRestoreObjectReader,
  refuseIfRestoreObjectsAbsent,
  type RestoreObjectReader,
} from "./restore-openbao-objects.js";

function madeUpReader(present: {
  namespace: boolean;
  serviceAccount: boolean;
}): {
  reader: RestoreObjectReader;
  hasNamespace: ReturnType<typeof vi.fn>;
  hasServiceAccount: ReturnType<typeof vi.fn>;
} {
  const hasNamespace = vi.fn(async () => present.namespace);
  const hasServiceAccount = vi.fn(async () => present.serviceAccount);
  return {
    reader: { hasNamespace, hasServiceAccount },
    hasNamespace,
    hasServiceAccount,
  };
}

test("refuseIfRestoreObjectsAbsent refuses an absent namespace and names the flag activation rule", async () => {
  const { reader, hasServiceAccount } = madeUpReader({
    namespace: false,
    serviceAccount: true,
  });
  await expect(refuseIfRestoreObjectsAbsent(reader)).rejects.toThrow(
    OpenBaoRefusedError,
  );
  await expect(refuseIfRestoreObjectsAbsent(reader)).rejects.toThrow(
    "the namespace kore-backup is absent, so the OpenBao restore did not run; the flag database-backups creates it; the flag goes on only through harness flag activate, after its recorded proof; the restore stays refused until then",
  );
  expect(hasServiceAccount).not.toHaveBeenCalled();
});

test("refuseIfRestoreObjectsAbsent refuses an absent ServiceAccount and names the flag activation rule", async () => {
  const { reader, hasNamespace, hasServiceAccount } = madeUpReader({
    namespace: true,
    serviceAccount: false,
  });
  await expect(refuseIfRestoreObjectsAbsent(reader)).rejects.toThrow(
    "the ServiceAccount kore-backup-openbao-restore in namespace kore-backup is absent, so the OpenBao restore did not run; the release chart declares it while openbao-restore-login and database-backups are on, and the restore command of Restore an OpenBao snapshot from the controller into a fresh instance (https://github.com/corekraft/kore/issues/1660) creates it; the restore stays refused until then",
  );
  expect(hasNamespace).toHaveBeenCalledWith("kore-backup");
  expect(hasServiceAccount).toHaveBeenCalledWith(
    "kore-backup",
    "kore-backup-openbao-restore",
  );
});

test("refuseIfRestoreObjectsAbsent accepts a present namespace and ServiceAccount and reads no OpenBao", async () => {
  const calls: string[] = [];
  const reader: RestoreObjectReader = {
    hasNamespace: async (namespace) => {
      calls.push(`namespace:${namespace}`);
      return true;
    },
    hasServiceAccount: async (namespace, name) => {
      calls.push(`serviceaccount:${namespace}/${name}`);
      return true;
    },
  };
  await expect(refuseIfRestoreObjectsAbsent(reader)).resolves.toBeUndefined();
  expect(calls).toEqual([
    "namespace:kore-backup",
    "serviceaccount:kore-backup/kore-backup-openbao-restore",
  ]);
});

test("kubectlRestoreObjectReader reads the namespace and ServiceAccount through kubectl in the environment's context", async () => {
  const run = vi
    .fn()
    .mockResolvedValueOnce({
      stdout: "namespace/kore-backup\n",
      stderr: "",
      code: 0,
    })
    .mockResolvedValueOnce({
      stdout: "serviceaccount/kore-backup-openbao-restore\n",
      stderr: "",
      code: 0,
    });
  const reader = kubectlRestoreObjectReader(
    { run } as unknown as Runner,
    "kore-nonprod",
  );
  expect(await reader.hasNamespace("kore-backup")).toBe(true);
  expect(
    await reader.hasServiceAccount(
      "kore-backup",
      "kore-backup-openbao-restore",
    ),
  ).toBe(true);
  expect(run.mock.calls).toEqual([
    [
      "kubectl",
      [
        "--context",
        "kore-nonprod",
        "get",
        "namespace",
        "kore-backup",
        "--ignore-not-found",
        "-o",
        "name",
      ],
      { capture: true },
    ],
    [
      "kubectl",
      [
        "--context",
        "kore-nonprod",
        "get",
        "serviceaccount",
        "kore-backup-openbao-restore",
        "-n",
        "kore-backup",
        "--ignore-not-found",
        "-o",
        "name",
      ],
      { capture: true },
    ],
  ]);
});

test("kubectlRestoreObjectReader reports an empty --ignore-not-found answer as absent", async () => {
  const run = vi.fn(async () => ({ stdout: "", stderr: "", code: 0 }));
  const reader = kubectlRestoreObjectReader(
    { run } as unknown as Runner,
    "kore-nonprod",
  );
  expect(await reader.hasNamespace("kore-backup")).toBe(false);
});

test("kubectlRestoreObjectReader names the context and cause when kubectl cannot read", async () => {
  const run = vi.fn(async () => {
    throw new Error("connection refused");
  });
  const reader = kubectlRestoreObjectReader(
    { run } as unknown as Runner,
    "kore-nonprod",
  );
  await expect(reader.hasNamespace("kore-backup")).rejects.toThrow(
    "could not read the namespace kore-backup in kore-nonprod: connection refused. Check the cluster with kubectl --context kore-nonprod cluster-info, then run the restore again",
  );
});
