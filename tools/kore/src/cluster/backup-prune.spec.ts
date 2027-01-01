import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  controllerCredentials,
  errorText,
} from "./backup-controller-credentials.js";
import { pruneBackups, type PruneOptions } from "./backup-prune.js";
import {
  prunableBackups,
  retentionPlan,
  retentionReason,
} from "./backup-retention.js";
import type { ObjectAdmin, ObjectReader } from "./backup-s3-admin.js";
import type { S3Credentials } from "./backup-s3.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./backup-controller-credentials.js", () => ({
  controllerCredentials: vi.fn(),
  errorText: vi.fn(),
}));
vi.mock("./backup-retention.js", () => ({
  prunableBackups: vi.fn(),
  retentionReason: vi.fn(),
  retentionPlan: vi.fn(),
}));

const READ: S3Credentials = { accessKeyId: "AK-READ", secretAccessKey: "SK-R" };
const DELETE: S3Credentials = {
  accessKeyId: "AK-DELETE",
  secretAccessKey: "SK-D",
};
const OLD = "vps/golden-path/pg-main/app/2026-11-01T02-00-00Z.sql.age";
const OLDER = "vps/golden-path/pg-main/app/2026-10-31T02-00-00Z.sql.age";
const LISTING = [
  OLD,
  OLDER,
  "vps/golden-path/pg-main/app/2026-11-20T02-00-00Z.sql.age",
];

function repository(): Repository {
  return {
    root: "/repo",
    environment: {
      name: "vps",
      provider: "managed",
      kubeContext: "kore-vps",
      backup: {
        target: {
          endpoint: "https://s3.example.com",
          bucket: "backups",
          region: "eu-west-1",
          pathStyle: true,
          kind: "interim",
          credentials: { secret: "backup-write" },
        },
        retention: { daily: 14 },
        schedule: "02:00",
      },
    },
  } as unknown as Repository;
}

function world(
  options: {
    decryptFails?: boolean;
    failOn?: string;
    listFailure?: string;
    removeFailure?: string;
    store?: Set<string>;
  } = {},
) {
  const log: string[] = [];
  vi.mocked(controllerCredentials).mockImplementation(
    async (_runner, _root, _environment, secret) => {
      log.push(`credential:${secret}`);
      if (options.decryptFails === true) {
        throw new Error(
          "could not decrypt /repo/infra/environments/vps/controller-secrets/backup-write-read.enc.yaml: no identity matched",
        );
      }
      return secret.endsWith("-read") ? READ : DELETE;
    },
  );
  const admin = vi.fn(
    (credentials: S3Credentials): ObjectAdmin & ObjectReader => ({
      list: async (prefix) => {
        log.push(`list:${credentials.accessKeyId}:${prefix}`);
        if (options.listFailure !== undefined) {
          throw new Error(options.listFailure);
        }
        return options.store === undefined ? LISTING : [...options.store];
      },
      get: async () => "",
      remove: async (key) => {
        log.push(`remove:${credentials.accessKeyId}:${key}`);
        if (options.failOn === key) {
          throw new Error(
            options.removeFailure ??
              `removing ${key} from backups failed with HTTP 500`,
          );
        }
        options.store?.delete(key);
      },
    }),
  );
  const confirm = vi.fn(async (_question: string) => {
    log.push("confirm");
    return true;
  });
  const deps: PruneOptions = {
    runner: {} as unknown as Runner,
    admin,
    confirm,
    inCluster: false,
  };
  return { deps, admin, confirm, log };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(prunableBackups).mockReturnValue([OLDER]);
  vi.mocked(retentionReason).mockReturnValue(undefined);
  vi.mocked(retentionPlan).mockImplementation(async (keys, keep) => {
    const selected = vi.mocked(prunableBackups)(keys, keep);
    const reason = vi.mocked(retentionReason)(keys, keep);
    return {
      selected,
      unverified: [],
      ...(reason === undefined ? {} : { reason }),
    };
  });
  vi.mocked(errorText).mockImplementation((error) =>
    error instanceof Error ? error.message : String(error),
  );
});

test("prune refuses while database-backups is off, with the flag's only way on, and reads no credential and touches no target", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const { deps, admin } = world();
  await expect(pruneBackups(repository(), deps)).rejects.toThrow(
    new Error(
      "database-backups is off in vps; backup prune runs only where that flag is on, so nothing was read or deleted; the flag turns on only through harness flag activate, after its live-run outcome is recorded (ADR 0155)",
    ),
  );
  expect(controllerCredentials).not.toHaveBeenCalled();
  expect(admin).not.toHaveBeenCalled();
});

test("prune refuses an environment with no backup.target, naming the overlay fix, before any credential is read", async () => {
  const undeclared = {
    root: "/repo",
    environment: { name: "vps", provider: "managed", kubeContext: "kore-vps" },
  } as unknown as Repository;
  const { deps } = world();
  await expect(pruneBackups(undeclared, deps)).rejects.toThrow(
    new Error(
      "no backup.target is declared for vps, so there is nothing to prune; declare backup.target in the vps overlay (ADR 0155)",
    ),
  );
  expect(controllerCredentials).not.toHaveBeenCalled();
});

test("prune refuses inside a job or a pod, before any credential is read", async () => {
  const { deps } = world();
  await expect(
    pruneBackups(repository(), { ...deps, inCluster: true }),
  ).rejects.toThrow(
    new Error(
      "backup prune never runs from a job or a pod; run it from the controller's terminal, where the delete credential is held (ADR 0155)",
    ),
  );
  expect(controllerCredentials).not.toHaveBeenCalled();
});

test("prune refuses when there is no terminal to ask consent on, before any credential is read", async () => {
  const { deps } = world();
  await expect(
    pruneBackups(repository(), { ...deps, confirm: undefined }),
  ).rejects.toThrow(
    new Error(
      "backup prune needs a terminal to ask for consent; run it in a terminal, nothing was deleted",
    ),
  );
  expect(controllerCredentials).not.toHaveBeenCalled();
});

test("the listing uses the controller's read credential and the deletes its delete credential, each from a controller document, never the box's write document", async () => {
  const { deps, log } = world();
  await pruneBackups(repository(), deps);
  expect(log.filter((entry) => entry.startsWith("credential:"))).toEqual([
    "credential:backup-write-read",
    "credential:backup-write-delete",
  ]);
  expect(log.filter((entry) => entry.startsWith("list:"))).toEqual([
    "list:AK-READ:vps/",
  ]);
  expect(log.filter((entry) => entry.startsWith("remove:"))).toEqual([
    `remove:AK-DELETE:${OLDER}${MANIFEST_SUFFIX}`,
    `remove:AK-DELETE:${OLDER}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`,
    `remove:AK-DELETE:${OLDER}`,
  ]);
});

test("only the backups retention selects are removed, each manifest before its object, and only after consent", async () => {
  const { deps, log, confirm } = world();
  const report = await pruneBackups(repository(), deps);
  expect(prunableBackups).toHaveBeenCalledWith(LISTING, 14);
  expect(confirm).toHaveBeenCalledWith(
    "Delete 1 backup object(s) from backups at https://s3.example.com, keeping the newest 14 per database? Type y to delete: ",
  );
  expect(log).toEqual([
    "credential:backup-write-read",
    "list:AK-READ:vps/",
    "confirm",
    "credential:backup-write-delete",
    `remove:AK-DELETE:${OLDER}${MANIFEST_SUFFIX}`,
    `remove:AK-DELETE:${OLDER}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`,
    `remove:AK-DELETE:${OLDER}`,
  ]);
  expect(report).toEqual({
    status: "pruned",
    bucket: "backups",
    deleted: [OLDER],
  });
});

test("no file of a pruned backup stays", async () => {
  const store = new Set([
    ...LISTING,
    `${OLDER}${MANIFEST_SUFFIX}`,
    `${OLDER}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`,
  ]);
  const { deps } = world({ store });
  const filesOfOlder = () => [...store].filter((key) => key.startsWith(OLDER));
  expect(filesOfOlder()).toHaveLength(3);
  await pruneBackups(repository(), deps);
  expect(filesOfOlder()).toEqual([]);
});

test("prune keeps the copies its overlay names, so a nonprod run keeps 3 and its consent question says 3", async () => {
  const base = repository();
  const nonprod = {
    ...base,
    environment: {
      ...base.environment,
      name: "nonprod",
      backup: { ...base.environment.backup!, retention: { daily: 3 } },
    },
  } as unknown as Repository;
  const { deps, confirm } = world();
  await pruneBackups(nonprod, deps);
  expect(prunableBackups).toHaveBeenCalledWith(LISTING, 3);
  expect(confirm).toHaveBeenCalledWith(
    "Delete 1 backup object(s) from backups at https://s3.example.com, keeping the newest 3 per database? Type y to delete: ",
  );
});

test("a refused consent deletes nothing, and names the rerun that asks again", async () => {
  const { deps, confirm, log } = world();
  confirm.mockResolvedValueOnce(false);
  await expect(pruneBackups(repository(), deps)).rejects.toThrow(
    new Error(
      "backup prune was not confirmed; nothing was deleted; rerun kore backup prune --environment vps and type y to delete",
    ),
  );
  expect(log.some((entry) => entry.startsWith("remove:"))).toBe(false);
});
