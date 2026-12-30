import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  backupFlag,
  ruleNamed,
  staleTitle,
} from "./backup-alert-rules-support.js";
import {
  chartDir,
  render,
  thresholdOf,
} from "./platform-alert-rules-support.js";

const staleKey = "backupStaleSeconds";
const defaultStaleSeconds = 129600;

const renderWithStaleSeconds = async (seconds: number) =>
  render(
    await chartDir(),
    JSON.stringify({ features: { [backupFlag]: true } }),
    JSON.stringify({ [staleKey]: seconds }),
  );

async function filesUnder(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(
    entries.map((entry) => {
      const path = join(directory, entry.name);
      return entry.isDirectory() ? filesUnder(path) : [path];
    }),
  );
  return nested.flat();
}

test("the stale backup rule thresholds at the default of exactly 129600 seconds, 1.5 days, with no margin", async () => {
  const rule = ruleNamed(
    await render(
      await chartDir(),
      JSON.stringify({ features: { [backupFlag]: true } }),
    ),
    staleTitle,
  );
  expect(thresholdOf(rule).params[0]).toBe(defaultStaleSeconds);
});

test("a lowered stale limit of 600 seconds thresholds the stale rule at 600", async () => {
  const rule = ruleNamed(await renderWithStaleSeconds(600), staleTitle);
  expect(thresholdOf(rule).params[0]).toBe(600);
});

test("no file under infra/environments sets the stale limit, so main holds 129600 in every environment", async () => {
  const environments = join(await findRoot(), "infra/environments");
  const files = await filesUnder(environments);
  const setters = await Promise.all(
    files.map(async (file) =>
      (await readFile(file, "utf8")).includes(staleKey) ? file : undefined,
    ),
  );
  expect(setters.filter((file) => file !== undefined)).toEqual([]);
});

test("refuses a stale limit above 129600 seconds and names the value to set", async () => {
  await expect(renderWithStaleSeconds(defaultStaleSeconds + 1)).rejects.toThrow(
    /backupStaleSeconds is 129601.*above 129600 seconds.*Set it to 129600/s,
  );
});

test("refuses a stale limit of zero seconds and names the value to set", async () => {
  await expect(renderWithStaleSeconds(0)).rejects.toThrow(
    /backupStaleSeconds is 0.*not more than zero.*Set it to 129600/s,
  );
});

test("refuses a stale limit that is not a whole number of seconds and names the value to set", async () => {
  await expect(renderWithStaleSeconds(129600.5)).rejects.toThrow(
    /backupStaleSeconds is 129600\.5.*not a whole number of seconds.*Set it to 129600/s,
  );
});
