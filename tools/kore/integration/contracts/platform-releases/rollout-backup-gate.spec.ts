import { expect, test, vi } from "vitest";
import {
  loadRepository,
  platformOwnedDatabases,
  type Repository,
} from "../../../src/config/index.js";
import type { Runner } from "../../../src/runtime/index.js";
import {
  platformUpGated,
  RolloutBackupRefusedError,
} from "../../../src/platform/index.js";

interface RecordedCall {
  command: string;
  args: string[];
  options?: unknown;
}

const throwawayContext = "kore-throwaway";
const locks = { chartLock: undefined, templateLock: undefined };

function recordingRunner(calls: RecordedCall[]): Runner {
  return {
    async run(command, args, options) {
      calls.push({ command, args: [...args], options });
      const items = platformOwnedDatabases.map((name) => ({
        metadata: { name },
      }));
      return { stdout: JSON.stringify({ items }), stderr: "", code: 0 };
    },
  };
}

async function throwawayRepository(
  databaseBackups: boolean,
): Promise<Repository> {
  const repository = await loadRepository("local");
  return {
    ...repository,
    environment: {
      ...repository.environment,
      name: "throwaway",
      kubeContext: throwawayContext,
      features: {
        ...repository.environment.features,
        "database-backups": databaseBackups,
      },
    },
    backupFacts: { targetKind: "interim", services: {} },
  };
}

test("with database-backups on and no restorable backup, platform up refuses naming #1649, the issue Take a backup on demand with kore data backup, after one read-only list of the retained databases, and never applies the rollout", async () => {
  const calls: RecordedCall[] = [];
  const up = vi.fn(async () => {});
  const attempt = platformUpGated({
    repository: await throwawayRepository(true),
    runner: recordingRunner(calls),
    locks,
    up,
  });
  await expect(attempt).rejects.toBeInstanceOf(RolloutBackupRefusedError);
  await expect(attempt).rejects.toThrow("#1649");
  expect(up).not.toHaveBeenCalled();
  expect(calls).toEqual([
    {
      command: "kubectl",
      args: [
        "--context",
        throwawayContext,
        "get",
        "cluster.postgresql.cnpg.io",
        "--all-namespaces",
        "--selector",
        "platform.kore.dev/retention=Retain",
        "-o",
        "json",
      ],
      options: { capture: true },
    },
  ]);
});

test("with database-backups off, platform up applies the rollout and lists no database, so the runner records no call", async () => {
  const calls: RecordedCall[] = [];
  const up = vi.fn(async () => {});
  await platformUpGated({
    repository: await throwawayRepository(false),
    runner: recordingRunner(calls),
    locks,
    up,
  });
  expect(up).toHaveBeenCalledOnce();
  expect(calls).toEqual([]);
});
