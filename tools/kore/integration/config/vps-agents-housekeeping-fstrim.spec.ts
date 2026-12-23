import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const run = promisify(execFile);
const playbookPath =
  "infra/hosts/vps/test/render-agents-housekeeping-fstrim.yaml";
const epycPlayPath = "infra/hosts/vps/epyc.yaml";
const dailyAt07 = "OnCalendar=*-*-* 07:00:00 UTC";

async function renderDropIn(): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), "agents-housekeeping-fstrim-"));
  const out = join(dir, "override.conf");
  try {
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      join(await findRoot(), playbookPath),
      "-e",
      `out=${out}`,
    ]);
    return (await readFile(out, "utf8"))
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function scheduleLines(lines: string[]): string[] {
  return lines.filter((line) => line.startsWith("OnCalendar="));
}

test("the drop-in makes fstrim run every day at 07:00 UTC", async () => {
  assert.deepEqual(scheduleLines(await renderDropIn()), [
    "OnCalendar=",
    dailyAt07,
  ]);
});

test("the drop-in clears the weekly schedule of fstrim.timer before it sets the daily one, so fstrim does not also run weekly", async () => {
  const lines = scheduleLines(await renderDropIn());
  assert.equal(lines[0], "OnCalendar=", "the first schedule line must reset");
  assert.ok(
    !lines.some((line) => line.includes("weekly")),
    "no schedule line may keep the weekly calendar",
  );
});

test("the drop-in clears the random delay of fstrim.timer, so the daily run starts at 07:00 UTC and not up to 100 minutes later", async () => {
  assert.ok((await renderDropIn()).includes("RandomizedDelaySec=0"));
});

test("the daily run starts at or after 06:00 UTC, outside the quiet hour from 00:00 to 06:00 UTC", async () => {
  const daily = scheduleLines(await renderDropIn()).find(
    (line) => line !== "OnCalendar=",
  );
  const hour = Number(/(\d{2}):\d{2}:\d{2} UTC$/.exec(daily ?? "")?.[1]);
  assert.ok(
    hour >= 6,
    `the daily run is ${daily ?? "missing"}, inside the quiet hour`,
  );
});

test("a boot inside the quiet hour does not start a missed run, because the timer does not catch up", async () => {
  assert.ok((await renderDropIn()).includes("Persistent=false"));
});

test("only the kore-agent-runner play applies the agents-housekeeping role", async () => {
  type Play = { hosts: string; roles?: (string | { role: string })[] };
  const plays: Play[] = parse(
    await readFile(join(await findRoot(), epycPlayPath), "utf8"),
  );
  const applying = plays
    .filter((play) =>
      (play.roles ?? []).some((role) =>
        typeof role === "string"
          ? role === "agents-housekeeping"
          : role.role === "agents-housekeeping",
      ),
    )
    .map((play) => play.hosts);
  assert.deepEqual(applying, ["kore-agent-runner"]);
});
