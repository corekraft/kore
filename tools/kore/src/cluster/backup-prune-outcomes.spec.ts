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
        return LISTING;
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

test("when retention selects nothing, no consent is asked and nothing is removed", async () => {
  vi.mocked(prunableBackups).mockReturnValue([]);
  const { deps, confirm, admin } = world();
  expect(await pruneBackups(repository(), deps)).toEqual({
    status: "nothing-to-prune",
    bucket: "backups",
    deleted: [],
  });
  expect(confirm).not.toHaveBeenCalled();
  expect(admin).toHaveBeenCalledTimes(1);
});

test("when no full set exists, prune removes nothing and reports the reason", async () => {
  const reason =
    "no full set of dump, manifest and signature exists under vps/golden-path/pg-main/app: nothing in that group was selected";
  vi.mocked(prunableBackups).mockReturnValue([]);
  vi.mocked(retentionReason).mockReturnValue(reason);
  const { deps, confirm, admin } = world();
  expect(await pruneBackups(repository(), deps)).toEqual({
    status: "nothing-to-prune",
    bucket: "backups",
    deleted: [],
    reason,
  });
  expect(prunableBackups).toHaveBeenCalledWith(LISTING, 14);
  expect(retentionReason).toHaveBeenCalledWith(LISTING, 14);
  expect(confirm).not.toHaveBeenCalled();
  expect(admin).toHaveBeenCalledTimes(1);
});

test("a group with no full set while another group is pruned keeps its reason in the report", async () => {
  const reason =
    "no full set of dump, manifest and signature exists under vps/other/db: nothing in that group was selected";
  vi.mocked(retentionReason).mockReturnValue(reason);
  const { deps } = world();
  expect(await pruneBackups(repository(), deps)).toEqual({
    status: "pruned",
    bucket: "backups",
    deleted: [OLDER],
    reason,
  });
});

test("a controller credential that cannot be read stops the run before the target is touched", async () => {
  const { deps, admin } = world({ decryptFails: true });
  await expect(pruneBackups(repository(), deps)).rejects.toThrow(
    "could not decrypt /repo/infra/environments/vps/controller-secrets/backup-write-read.enc.yaml: no identity matched",
  );
  expect(admin).not.toHaveBeenCalled();
});

test("a listing that fails stops the run before consent, names the fix and the rerun, and reads no delete credential", async () => {
  const { deps, confirm, log } = world({
    listFailure:
      "listing vps/ from backups failed with HTTP 403: AccessDenied; check that the read credential may list backups/vps/ and the endpoint is right",
  });
  const failure = await pruneBackups(repository(), deps).catch(
    (error: unknown) => error,
  );
  expect((failure as Error).message).toBe(
    "listing vps/ from backups failed with HTTP 403: AccessDenied; check that the read credential may list backups/vps/ and the endpoint is right; then rerun kore backup prune --environment vps",
  );
  expect(confirm).not.toHaveBeenCalled();
  expect(log.filter((entry) => entry.startsWith("credential:"))).toEqual([
    "credential:backup-write-read",
  ]);
  expect(log.some((entry) => entry.startsWith("remove:"))).toBe(false);
});

test("a removal that fails part way stops the run, names how far it got, and says a rerun finishes it", async () => {
  vi.mocked(prunableBackups).mockReturnValue([OLDER, OLD]);
  const { deps } = world({ failOn: OLD });
  await expect(pruneBackups(repository(), deps)).rejects.toThrow(
    new Error(
      `removing ${OLD} from backups failed with HTTP 500; 1 of 2 backups were pruned before this; rerun kore backup prune --environment vps to finish`,
    ),
  );
});

test("a refused first removal names the delete fix and says nothing was pruned, never a rerun to finish", async () => {
  const refused = `removing ${OLDER} from backups failed with HTTP 403: AccessDenied; check that the delete credential may delete objects under backups/vps/ and the endpoint is right`;
  const { deps } = world({ failOn: OLDER, removeFailure: refused });
  const failure = await pruneBackups(repository(), deps).catch(
    (error: unknown) => error,
  );
  expect((failure as Error).message).toBe(
    `${refused}; no backup was pruned before this`,
  );
  expect((failure as Error).message).not.toContain("to finish");
});
