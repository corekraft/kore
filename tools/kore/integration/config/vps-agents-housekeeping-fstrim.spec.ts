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
const everyFourHours = "OnCalendar=*-*-* 00,04,08,12,16,20:00:00 UTC";
const rootTrimLine = "ExecStart=/sbin/fstrim --verbose --quiet-unsupported /";

type Rendered = { timer: string[]; service: string[] };

async function renderDropIns(): Promise<Rendered> {
  const dir = await mkdtemp(join(tmpdir(), "agents-housekeeping-fstrim-"));
  const timerOut = join(dir, "timer-override.conf");
  const serviceOut = join(dir, "service-override.conf");
  try {
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      join(await findRoot(), playbookPath),
      "-e",
      `timer_out=${timerOut}`,
      "-e",
      `service_out=${serviceOut}`,
    ]);
    return {
      timer: splitLines(await readFile(timerOut, "utf8")),
      service: splitLines(await readFile(serviceOut, "utf8")),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function splitLines(text: string): string[] {
  return text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function scheduleLines(lines: string[]): string[] {
  return lines.filter((line) => line.startsWith("OnCalendar="));
}

test("the timer drop-in makes fstrim run every four hours, at 00, 04, 08, 12, 16 and 20 UTC", async () => {
  assert.deepEqual(scheduleLines((await renderDropIns()).timer), [
    "OnCalendar=",
    everyFourHours,
  ]);
});

test("the timer drop-in clears the weekly schedule of fstrim.timer before it sets the four-hour one, so fstrim does not also run weekly", async () => {
  const lines = scheduleLines((await renderDropIns()).timer);
  assert.equal(lines[0], "OnCalendar=", "the first schedule line must reset");
  assert.ok(
    !lines.some((line) => line.includes("weekly")),
    "no schedule line may keep the weekly calendar",
  );
});

test("the timer drop-in clears the random delay of fstrim.timer, so each run starts on its slot and not up to 100 minutes later", async () => {
  assert.ok((await renderDropIns()).timer.includes("RandomizedDelaySec=0"));
});

test("the timer drop-in does not catch up a missed run at boot, so a boot starts no extra trim and the timer waits for its next slot", async () => {
  assert.ok((await renderDropIns()).timer.includes("Persistent=false"));
});

test("the service drop-in clears the stock ExecStart of fstrim.service before it sets its own, so the unit has one command", async () => {
  const lines = (await renderDropIns()).service;
  const execLines = lines.filter((line) => line.startsWith("ExecStart="));
  assert.deepEqual(execLines, ["ExecStart=", rootTrimLine]);
});

test("the service drop-in trims the root filesystem only, not every filesystem in fstab", async () => {
  const lines = (await renderDropIns()).service;
  const trim = lines.find((line) => line.startsWith("ExecStart=/"));
  assert.equal(trim, rootTrimLine);
  assert.ok(
    !lines.some((line) => /--all|--listed-in/.test(line)),
    "the service drop-in must not trim all filesystems",
  );
});

test("the service drop-in runs fstrim at low CPU priority, with nice 19", async () => {
  assert.ok((await renderDropIns()).service.includes("Nice=19"));
});

test("the service drop-in runs fstrim at idle I/O priority", async () => {
  assert.ok((await renderDropIns()).service.includes("IOSchedulingClass=idle"));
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
