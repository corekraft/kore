import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { join, relative } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const flagName = "t3-code";
const flagVariable = "agents_t3_enabled";
const roleDir = "infra/hosts/vps/roles/agents";
const defaultsPath = `${roleDir}/defaults/main.yaml`;

type Play = {
  hosts: string;
  vars?: Record<string, unknown>;
};

async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

async function readParsed(path: string): Promise<unknown> {
  return parse(await readRoot(path));
}

async function listFiles(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFiles(path)));
    } else if (entry.isFile()) {
      files.push(path);
    }
  }
  return files;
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

test("the t3-code flag is declared in the catalog for prod alone, where the kore-agent-runner play reads it", async () => {
  const entry = findFlagEntry(await readParsed("infra/catalog/flags.yaml"));
  assert.ok(
    entry,
    `add ${flagName} to infra/catalog/flags.yaml with kind feature and applies prod`,
  );
  assert.equal(entry.kind, "feature");
  assert.deepEqual(entry.applies, ["prod"]);
});

test("the prod overlay sets t3-code true, the activation, and no other overlay lists it", async () => {
  const prod = (await readParsed(
    "infra/environments/prod/environment.yaml",
  )) as { features: Record<string, unknown> };
  assert.equal(prod.features[flagName], true);
  for (const name of ["local", "vps", "managed-example", "nonprod"]) {
    const overlay = (await readParsed(
      `infra/environments/${name}/environment.yaml`,
    )) as { features: Record<string, unknown> };
    assert.equal(Object.hasOwn(overlay.features, flagName), false, name);
  }
});

test("the role has no bare t3 flag default and the kore-agent-runner play reads t3-code from the prod overlay with default false", async () => {
  const defaults = (await readParsed(defaultsPath)) as Record<string, unknown>;
  assert.equal(
    Object.hasOwn(defaults, flagVariable),
    false,
    `remove ${flagVariable} from the role defaults`,
  );
  const plays = (await readParsed("infra/hosts/vps/epyc.yaml")) as Play[];
  const play = plays.find(
    (candidate) => candidate.hosts === "kore-agent-runner",
  );
  assert.ok(play, "the epyc play has no kore-agent-runner play");
  const read = play.vars?.[flagVariable];
  assert.ok(typeof read === "string", "the play sets no flag read");
  assert.match(read, /environments\/prod\/environment\.yaml/);
  assert.match(
    read,
    new RegExp(`features\\['${flagName}'\\] \\| default\\(false\\)`),
  );
});

test("the agents role pins t3 to the exact 0.1.18 release and the checksum of its linux x64 tarball", async () => {
  const defaults = await readRoot(defaultsPath);
  assert.match(defaults, /^agents_t3_version: "0\.1\.18"$/m);
  assert.match(
    defaults,
    /^agents_t3_sha256: "f0e117ca1fd9319a6161db432f99db7f51ef26d59e1efdb5dd3001eab97f75b2"$/m,
  );
});

test("the pinned t3 version appears only in the agents role defaults, not in its tasks or in .mise.toml", async () => {
  const root = await findRoot();
  const holders: string[] = [];
  for (const file of await listFiles(join(root, roleDir))) {
    const text = await readFile(file, "utf8");
    if (text.includes("0.1.18")) {
      holders.push(relative(root, file).split("\\").join("/"));
    }
  }
  assert.deepEqual(holders, [defaultsPath]);
  const mise = await readRoot(".mise.toml");
  assert.doesNotMatch(mise, /0\.1\.18/);
});
