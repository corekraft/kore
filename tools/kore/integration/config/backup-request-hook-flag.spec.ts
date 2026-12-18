import assert from "node:assert/strict";
import { test } from "vitest";
import {
  appliedFlags,
  flagEntry,
  loadRepository,
} from "../../src/config/index.js";

const flag = "backup-request-hook";
const overlays = ["local", "vps", "managed-example", "nonprod", "prod"];

test("the catalog declares backup-request-hook as a feature flag that requires database-backups", async () => {
  const { flags } = await loadRepository("vps");
  const entry = flagEntry(flags, flag);
  assert.equal(entry?.kind, "feature");
  assert.deepEqual(entry?.requires, ["database-backups"]);
});

test("each overlay sets backup-request-hook to false, so the backup hook stays a Job", async () => {
  for (const name of overlays) {
    const { environment } = await loadRepository(name);
    assert.equal(environment.features?.[flag], false, name);
  }
});

test("backup-request-hook is one of the flags that apply to vps in the loaded manifest", async () => {
  const { flags } = await loadRepository("vps");
  assert.ok(appliedFlags(flags, "vps").includes(flag));
});
