import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import {
  flagEntry,
  findRoot,
  loadRepository,
  requiredFlags,
  validateRepository,
} from "../../src/config/index.js";
import type { Environment, Repository } from "../../src/config/index.js";

type Backup = NonNullable<Environment["backup"]>;

async function rejectionOf(repository: Repository): Promise<string> {
  try {
    await validateRepository(repository);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return "";
}

test("a vps overlay declaring an off-host backup target on s3.example.com validates against the real .sops.yaml recipient", async () => {
  const base = await loadRepository("vps");
  assert.equal(base.sopsRecipients?.length, 1);
  await validateRepository({
    ...base,
    environment: {
      ...base.environment,
      backup: {
        target: {
          endpoint: "https://s3.example.com",
          bucket: "kore-backups",
          region: "us-east-1",
          pathStyle: false,
          credentials: { secret: "kore-backup-target" },
          kind: "off-host",
        },
        retention: { daily: 14 },
        schedule: "03:30",
      },
    },
  });
});

test("the prod overlay keeps the off-host backup target of vps, with the retention and schedule of vps and nothing else, since only vps is interim", async () => {
  const vps = await loadRepository("vps");
  const vpsBackup = vps.environment.backup;
  assert.ok(vpsBackup);
  const expected: Backup = {
    ...vpsBackup,
    target: { ...vpsBackup.target, kind: "off-host" },
  };
  const prod = await loadRepository("prod");
  assert.deepEqual(prod.environment.backup, expected, "prod");
});

test("the nonprod overlay names its own backup bucket and keeps 3 daily copies, since nonprod backups last 3 days, and keeps the off-host target and schedule of vps", async () => {
  const vps = await loadRepository("vps");
  const vpsBackup = vps.environment.backup;
  assert.ok(vpsBackup);
  const nonprod = await loadRepository("nonprod");
  assert.deepEqual(nonprod.environment.backup, {
    ...vpsBackup,
    target: {
      ...vpsBackup.target,
      kind: "off-host",
      bucket: "kore-backups-nonprod",
    },
    retention: { daily: 3 },
  });
});

async function vpsWithTarget(
  fields: Record<string, unknown>,
  retention: unknown = { daily: 14 },
): Promise<Repository> {
  const base = await loadRepository("vps");
  return {
    ...base,
    environment: {
      ...base.environment,
      backup: {
        target: {
          endpoint: "https://s3.example.com",
          bucket: "kore-backups",
          region: "us-east-1",
          pathStyle: false,
          credentials: { secret: "kore-backup-target" },
          kind: "off-host",
          ...fields,
        },
        retention,
        schedule: "03:30",
      } as unknown as Backup,
    },
  };
}

test("a backup target with a field the record does not take is refused, and the message names the fields it may take", async () => {
  assert.equal(
    await rejectionOf(await vpsWithTarget({ region2: "eu-west-1" })),
    "backup.target.region2 is not a field of this record; the fields here are endpoint, bucket, region, pathStyle, caBundle, credentials, kind",
  );
});

test("the backup target kind is a closed choice of interim or off-host", async () => {
  assert.equal(
    await rejectionOf(await vpsWithTarget({ kind: "local" })),
    "backup.target.kind must be one of interim, off-host",
  );
});

test("the backup target endpoint is an https origin, and a plain http one is refused by its pattern", async () => {
  assert.equal(
    await rejectionOf(
      await vpsWithTarget({ endpoint: "http://s3.example.com" }),
    ),
    "backup.target.endpoint must match ^https://[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?$",
  );
});

test("the backup retention is the newest 14 daily backups, or 3 in the nonprod overlay only", async () => {
  assert.equal(
    await rejectionOf(await vpsWithTarget({}, { daily: 7 })),
    "backup.retention.daily must be 14, or 3 in the nonprod overlay only; got 7 in vps; set it to 14",
  );
});

test("the nonprod overlay as written keeps a daily count that the environment schema admits, and passes the config check", async () => {
  const nonprod = await loadRepository("nonprod");
  const daily = nonprod.environment.backup?.retention.daily;
  const schema = JSON.parse(
    await readFile(
      join(await findRoot(), "infra/environments/schema.json"),
      "utf8",
    ),
  );
  const admitted: unknown[] =
    schema.properties.backup.properties.retention.properties.daily.enum;
  assert.ok(admitted.includes(daily), `schema admits ${admitted.join(", ")}`);
  assert.doesNotMatch(await rejectionOf(nonprod), /retention/);
});

test("3 daily backups are accepted in the nonprod overlay, where the retention is judged to be valid", async () => {
  const nonprod = await loadRepository("nonprod");
  const backup = nonprod.environment.backup;
  assert.ok(backup);
  const message = await rejectionOf({
    ...nonprod,
    environment: {
      ...nonprod.environment,
      backup: { ...backup, retention: { daily: 3 } },
    },
  });
  assert.doesNotMatch(message, /retention/);
});

test("3 daily backups are refused outside the nonprod overlay, so prod and vps keep 14 copies", async () => {
  assert.match(
    await rejectionOf(await vpsWithTarget({}, { daily: 3 })),
    /backup\.retention\.daily must be 14, or 3 in the nonprod overlay only; got 3 in vps; set it to 14/,
  );
});

test("the backup flags are declared as features, openbao-snapshots requires openbao and database-backups, and both are off in every overlay", async () => {
  const { flags } = await loadRepository("vps");
  assert.deepEqual(flagEntry(flags, "database-backups")?.kind, "feature");
  assert.deepEqual(requiredFlags(flags, "database-backups"), []);
  assert.deepEqual(flagEntry(flags, "openbao-snapshots")?.kind, "feature");
  assert.deepEqual(requiredFlags(flags, "openbao-snapshots"), [
    "openbao",
    "database-backups",
  ]);
  for (const name of ["local", "vps", "managed-example"]) {
    const repository = await loadRepository(name);
    for (const flag of ["database-backups", "openbao-snapshots"]) {
      assert.equal(
        repository.environment.features?.[flag],
        false,
        `${name} ${flag}`,
      );
    }
  }
});

test("database-backups is off in the nonprod and prod overlays, openbao-snapshots applies to nonprod and not to prod, and openbao-snapshots is on in neither overlay", async () => {
  const { flags } = await loadRepository("prod");
  assert.ok(flagEntry(flags, "openbao-snapshots")?.applies.includes("nonprod"));
  assert.ok(!flagEntry(flags, "openbao-snapshots")?.applies.includes("prod"));
  for (const name of ["nonprod", "prod"]) {
    const repository = await loadRepository(name);
    assert.equal(
      repository.environment.features?.["database-backups"],
      false,
      name,
    );
    assert.notEqual(
      repository.environment.features?.["openbao-snapshots"],
      true,
      name,
    );
  }
});

test("a vps overlay with the backup flags on and no run-time endpoint is refused, naming each flag, the variable and its prerequisite", async () => {
  const base = await loadRepository("vps");
  const vpsBackup = base.environment.backup;
  assert.ok(vpsBackup);
  const message = await rejectionOf({
    ...base,
    environment: {
      ...base.environment,
      backup: {
        ...vpsBackup,
        target: { ...vpsBackup.target, kind: "off-host" },
      },
      features: {
        ...base.environment.features,
        "database-backups": true,
        "openbao-snapshots": true,
      },
    },
  });
  assert.equal(
    message,
    [
      "flag database-backups is on in the vps overlay, which needs the run-time value KORE_BACKUP_ENDPOINT, the endpoint of the off-host bucket; set it in the shell that runs kore or in ~/.kore/runtime.env, or turn database-backups off",
      'flag openbao-snapshots is on in the vps overlay but requires openbao, which is off there; set "openbao": true in the vps overlay, or turn openbao-snapshots off (ADR 0148)',
      "flag openbao-snapshots is on in the vps overlay, which needs the run-time value KORE_BACKUP_ENDPOINT, the endpoint of the off-host bucket; set it in the shell that runs kore or in ~/.kore/runtime.env, or turn openbao-snapshots off",
      "the recovery recipient is not set in .sops.yaml. recipients must list two public age recipients for vps, the vps recipient and the recovery recipient, and .sops.yaml lists 1: add the owner's recovery public recipient to that creation rule (ADR 0155)",
    ].join("\n"),
  );
});
