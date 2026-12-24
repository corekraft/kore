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
  "infra/hosts/vps/test/render-agents-housekeeping-prune.yaml";
const epycPlayPath = "infra/hosts/vps/epyc.yaml";
const flagCatalogPath = "infra/catalog/flags.yaml";
const prodOverlayPath = "infra/environments/prod/environment.yaml";
const flagName = "agent-runner-prune-finds-hc";
const hcFolder = "/home/agent/.local/bin";
const requireCheck = "--require-check";
type Play = { hosts: string; vars?: Record<string, string> };
const flagOffUnit = [
  "[Unit]",
  "Description=Remove merged, clean agent worktrees from /home/agent/development/corekraft/kore",
  "[Service]",
  "Type=oneshot",
  "User=agent",
  "Environment=PATH=/home/agent/.local/share/mise/shims:/usr/local/bin:/usr/bin:/bin",
  "WorkingDirectory=/home/agent/development/corekraft/kore",
  "ExecStart=/home/agent/.local/share/mise/shims/node /home/agent/development/corekraft/kore/skills/bin/harness.mjs session prune --apply",
  "Nice=19",
  "IOSchedulingClass=idle",
];

async function renderService(flagOn: boolean): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), "agents-housekeeping-prune-"));
  const serviceOut = join(dir, "kore-worktree-prune.service");
  try {
    await run("ansible-playbook", [
      "-i",
      "localhost,",
      "-c",
      "local",
      join(await findRoot(), playbookPath),
      "-e",
      `service_out=${serviceOut}`,
      "-e",
      `agents_housekeeping_prune_flag=${flagOn}`,
    ]);
    return (await readFile(serviceOut, "utf8"))
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line !== "");
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function pathOf(lines: string[]): string[] {
  const line = lines.find((text) => text.startsWith("Environment=PATH="));
  assert.ok(line, "the rendered prune service must set Environment=PATH");
  return line.slice("Environment=PATH=".length).split(":");
}

function findFlagEntry(node: unknown): Record<string, unknown> | undefined {
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findFlagEntry(item);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  }
  if (node !== null && typeof node === "object") {
    const record = node as Record<string, unknown>;
    if (record.name === flagName) {
      return record;
    }
    for (const value of Object.values(record)) {
      const found = findFlagEntry(value);
      if (found !== undefined) {
        return found;
      }
    }
  }
  return undefined;
}

test("the prune flag is declared in the catalog for prod alone", async () => {
  const entry = findFlagEntry(
    parse(await readFile(join(await findRoot(), flagCatalogPath), "utf8")),
  );
  assert.ok(
    entry,
    `add ${flagName} to ${flagCatalogPath} with kind feature and applies prod`,
  );
  assert.deepEqual(entry.applies, ["prod"]);
});

test("the prune flag is off in the prod overlay", async () => {
  const overlay = parse(
    await readFile(join(await findRoot(), prodOverlayPath), "utf8"),
  );
  assert.equal(overlay.features[flagName], false);
});

test("the play reads the prune flag from the prod overlay, with a default of off", async () => {
  const plays: Play[] = parse(
    await readFile(join(await findRoot(), epycPlayPath), "utf8"),
  );
  const play = plays.find(
    (candidate) => candidate.hosts === "kore-agent-runner",
  );
  const source = play?.vars?.agents_housekeeping_prune_flag ?? "";
  assert.match(
    source,
    new RegExp(`features\\['${flagName}'\\] \\| default\\(false\\)`),
  );
});

test("with the flag off, the prune service renders the same lines as on main", async () => {
  assert.deepEqual(await renderService(false), flagOffUnit);
});

test("with the flag on, the prune service PATH includes the folder that holds hc, so the timer finds hc", async () => {
  assert.ok(
    pathOf(await renderService(true)).includes(hcFolder),
    `the prune service PATH must include ${hcFolder}, where the agents role links hc`,
  );
});

test("with the flag on, the prune service PATH keeps the mise shims and the system folders", async () => {
  const path = pathOf(await renderService(true));
  for (const folder of [
    "/home/agent/.local/share/mise/shims",
    "/usr/local/bin",
    "/usr/bin",
    "/bin",
  ]) {
    assert.ok(
      path.includes(folder),
      `the prune service PATH must keep ${folder}`,
    );
  }
});

test("with the flag on, the prune service passes --require-check to session prune", async () => {
  const exec = (await renderService(true)).find((line) =>
    line.startsWith("ExecStart="),
  );
  assert.ok(
    exec?.endsWith(`session prune --apply ${requireCheck}`),
    exec ?? "the rendered prune service has no ExecStart line",
  );
});
