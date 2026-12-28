import { existsSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "vitest";
import {
  environmentRecordsFolder,
  findRoot,
  flagEntry,
  loadRepository,
} from "../../src/config/index.js";
import { rejectionOf } from "./flag-manifest-support.js";

const FLAG = "environment-records-stage";
const stageEnvironments = ["local", "nonprod"];

test("environment-records-stage is a feature flag that applies to local and nonprod", async () => {
  const { flags } = await loadRepository("nonprod");
  const entry = flagEntry(flags, FLAG);

  expect(entry?.kind).toBe("feature");
  expect(entry?.applies).toEqual(["local", "nonprod"]);
});

test("local and nonprod declare environment-records-stage off, so no environment turns it on", async () => {
  for (const name of stageEnvironments) {
    const repository = await loadRepository(name);
    expect(repository.environment.features?.[FLAG]).toBe(false);
  }
});

test("the overlay of local and nonprod with the flag off is valid", async () => {
  for (const name of stageEnvironments) {
    expect(await rejectionOf(await loadRepository(name))).toBe("");
  }
});

test("each records folder that the chart value names exists in the repository, with a .gitkeep so git holds it", async () => {
  const root = await findRoot();
  for (const name of stageEnvironments) {
    const folder = environmentRecordsFolder(name);
    expect(folder).toBeDefined();
    expect(existsSync(join(root, folder as string, ".gitkeep"))).toBe(true);
  }
});
