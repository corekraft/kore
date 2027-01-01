import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  controllerCredentials,
  errorText,
} from "./backup-controller-credentials.js";
import { pruneBackups, type PruneOptions } from "./backup-prune.js";
import { RetentionRefusedError, retentionPlan } from "./backup-retention.js";
import type { ObjectAdmin, ObjectReader } from "./backup-s3-admin.js";
import type { S3Credentials } from "./backup-s3.js";
import { MANIFEST_SUFFIX, SIGNATURE_SUFFIX } from "./export-manifest.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));
vi.mock("./backup-controller-credentials.js", () => ({
  controllerCredentials: vi.fn(),
  errorText: vi.fn(),
}));
vi.mock("./backup-retention.js", () => ({
  retentionPlan: vi.fn(),
  RetentionRefusedError: class extends Error {
    constructor(
      message: string,
      readonly selected: string[],
    ) {
      super(message);
      this.name = "RetentionRefusedError";
    }
  },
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

function world() {
  const log: string[] = [];
  vi.mocked(controllerCredentials).mockImplementation(
    async (_runner, _root, _environment, secret) => {
      log.push(`credential:${secret}`);
      return secret.endsWith("-read") ? READ : DELETE;
    },
  );
  const admin = vi.fn(
    (credentials: S3Credentials): ObjectAdmin & ObjectReader => ({
      list: async (prefix) => {
        log.push(`list:${credentials.accessKeyId}:${prefix}`);
        return LISTING;
      },
      get: async () => "",
      remove: async (key) => {
        log.push(`remove:${credentials.accessKeyId}:${key}`);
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
  vi.mocked(errorText).mockImplementation((error) =>
    error instanceof Error ? error.message : String(error),
  );
});

test("when verification finds fewer sets than it keeps, prune fails with the group name and deletes nothing", async () => {
  vi.mocked(retentionPlan).mockRejectedValue(
    new Error(
      "only 3 of 14 required sets verify under vps/golden-path/pg-main/app: nothing in that group was deleted",
    ),
  );
  const { deps, confirm, admin, log } = world();
  await expect(pruneBackups(repository(), deps)).rejects.toThrow(
    "only 3 of 14 required sets verify under vps/golden-path/pg-main/app",
  );
  expect(retentionPlan).toHaveBeenCalledWith(
    LISTING,
    14,
    expect.objectContaining({ environment: "vps" }),
  );
  expect(confirm).not.toHaveBeenCalled();
  expect(admin).toHaveBeenCalledTimes(1);
  expect(log.some((entry) => entry.startsWith("remove:"))).toBe(false);
});

test("an unverified set stays in the report while other sets are pruned", async () => {
  const unverified = [{ key: OLD, reason: "the signature does not verify" }];
  vi.mocked(retentionPlan).mockResolvedValue({ selected: [OLDER], unverified });
  const { deps } = world();
  expect(await pruneBackups(repository(), deps)).toEqual({
    status: "pruned",
    bucket: "backups",
    deleted: [OLDER],
    unverified,
  });
});

test("a short group with an unverified set prunes the other groups and ends with its error", async () => {
  const refused = new RetentionRefusedError(
    "only 1 of 2 required sets verify under vps/golden-path/pg-main/app; unverified sets: vps/golden-path/pg-main/app/2026-11-01T02-00-00Z.sql.age",
    [OLDER],
  );
  vi.mocked(retentionPlan).mockRejectedValue(refused);
  const { deps, confirm, log } = world();
  await expect(pruneBackups(repository(), deps)).rejects.toThrow(
    "only 1 of 2 required sets verify under vps/golden-path/pg-main/app; unverified sets: vps/golden-path/pg-main/app/2026-11-01T02-00-00Z.sql.age",
  );
  expect(confirm).toHaveBeenCalled();
  expect(log.filter((entry) => entry.startsWith("remove:"))).toEqual([
    `remove:AK-DELETE:${OLDER}${MANIFEST_SUFFIX}`,
    `remove:AK-DELETE:${OLDER}${MANIFEST_SUFFIX}${SIGNATURE_SUFFIX}`,
    `remove:AK-DELETE:${OLDER}`,
  ]);
});

test("a refused plan reports in its error how many keys of the other groups were deleted", async () => {
  const refused = new RetentionRefusedError(
    "only 1 of 2 required sets verify under vps/golden-path/pg-main/app; unverified sets: vps/golden-path/pg-main/app/2026-11-01T02-00-00Z.sql.age",
    [OLDER, OLD],
  );
  vi.mocked(retentionPlan).mockRejectedValue(refused);
  const { deps } = world();
  const failure = await pruneBackups(repository(), deps).catch(
    (error: unknown) => error,
  );
  expect(failure).toBeInstanceOf(RetentionRefusedError);
  expect((failure as Error).message).toBe(
    "only 1 of 2 required sets verify under vps/golden-path/pg-main/app; unverified sets: vps/golden-path/pg-main/app/2026-11-01T02-00-00Z.sql.age; the prune deleted 2 key(s) of the other groups",
  );
});
