import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  featureEnabled,
  flagEntry,
  loadRepository,
  notApplicableReason,
  validateRepository,
  type Repository,
} from "../../src/config/index.js";

const flag = "postgresql-image-mirror";
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];
const refusal =
  "postgresql-image-mirror is on in environment nonprod, which names no platformMirror: add platformMirror to its overlay, or turn the flag off";

function withFlag(repository: Repository, on: boolean): Repository {
  return {
    ...repository,
    environment: {
      ...repository.environment,
      features: { ...repository.environment.features, [flag]: on },
    },
  };
}

test("postgresql-image-mirror is on in vps, nonprod and prod, and is off in local and managed-example, so only the overlays the activation turned it on for take a mirror repository", async () => {
  for (const name of overlays) {
    const repository = await loadRepository(name);
    const on = name === "vps" || name === "nonprod" || name === "prod";
    assert.equal(repository.environment.features?.[flag], on, name);
    assert.equal(featureEnabled(repository.environment, flag), on, name);
  }
});

test("postgresql-image-mirror applies to vps, managed-example, nonprod and prod, and is not applicable to local, because the local overlay names no platformMirror", async () => {
  const { flags } = await loadRepository("local");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.applies, [
    "local",
    "vps",
    "managed-example",
    "nonprod",
    "prod",
  ]);
  assert.deepEqual(entry?.notApplicable, ["local"]);
  assert.ok(appliedFlags(flags, "vps").includes(flag), "vps applies the flag");
  assert.ok(
    appliedFlags(flags, "managed-example").includes(flag),
    "managed-example applies the flag",
  );
  assert.ok(appliedFlags(flags, "nonprod").includes(flag), "nonprod");
  assert.ok(appliedFlags(flags, "prod").includes(flag), "prod");
  assert.equal(appliedFlags(flags, "local").includes(flag), false, "local");
});

test("postgresql-image-mirror reports the reason local is not applicable, naming the missing platformMirror", async () => {
  const { flags } = await loadRepository("local");
  assert.equal(
    notApplicableReason(flags, flag, "local"),
    "The local overlay names no platformMirror, so there is no mirror repository to hand the PostgreSQL chart.",
  );
  assert.equal(notApplicableReason(flags, flag, "vps"), undefined);
});

test("validate refuses postgresql-image-mirror on in nonprod, which names no platformMirror, with the refusal text", async () => {
  const repository = withFlag(await loadRepository("nonprod"), true);
  delete repository.environment.platformMirror;
  const message = await validateRepository(repository).then(
    () => "",
    (error: Error) => error.message,
  );
  assert.deepEqual(
    message
      .split("\n")
      .filter((line) => line.startsWith("postgresql-image-mirror is on")),
    [refusal],
  );
});

test("validate accepts nonprod with postgresql-image-mirror on, because the nonprod overlay names a platformMirror, so no refusal text is reported", async () => {
  const repository = await loadRepository("nonprod");
  assert.equal(featureEnabled(repository.environment, flag), true);
  assert.ok(
    repository.environment.platformMirror,
    "nonprod names a platformMirror",
  );
  const warnings = await validateRepository(repository);
  assert.deepEqual(
    warnings.filter((line) => line.startsWith("postgresql-image-mirror is on")),
    [],
  );
});

test("validate does not refuse nonprod while postgresql-image-mirror is off, even with no platformMirror, so no refusal text is reported", async () => {
  const repository = withFlag(await loadRepository("nonprod"), false);
  delete repository.environment.platformMirror;
  const warnings = await validateRepository(repository);
  assert.deepEqual(
    warnings.filter((line) => line.startsWith("postgresql-image-mirror is on")),
    [],
  );
});
