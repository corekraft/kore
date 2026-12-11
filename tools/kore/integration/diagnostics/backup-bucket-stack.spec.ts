import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const root = await findRoot();
const stackDirectory = join(root, "infra/tofu/stacks/backup-bucket");
const day = 86_400;
const keptDailyBackups = 14;

interface Block {
  kind: string;
  labels: readonly string[];
  body: string;
}

const declaration =
  /^(resource|data|variable|output|terraform) ((?:"[^"]*" ?)*)\{/gm;

function blocks(text: string): Block[] {
  return [...text.matchAll(declaration)].map((match) => {
    const start = (match.index ?? 0) + match[0].length;
    let depth = 1;
    let end = start;
    while (depth > 0 && end < text.length) {
      if (text[end] === "{") {
        depth += 1;
      } else if (text[end] === "}") {
        depth -= 1;
      }
      end += 1;
    }
    return {
      kind: match[1] ?? "",
      labels: [...(match[2] ?? "").matchAll(/"([^"]*)"/g)].map(
        (label) => label[1] ?? "",
      ),
      body: text.slice(start, end - 1),
    };
  });
}

function attribute(body: string, name: string): string | undefined {
  const match = new RegExp(`^\\s*${name}\\s*=\\s*(.+?)\\s*$`, "m").exec(body);
  return match?.[1];
}

function seconds(body: string, name: string): number {
  const raw = new RegExp(`\\b${name}\\s*=\\s*(\\d+)`).exec(body)?.[1];
  assert.ok(raw, `${name} must be a literal number of seconds`);
  return Number(raw);
}

async function stackFiles(): Promise<Record<string, string>> {
  const names = (await readdir(stackDirectory))
    .filter((name) => name.endsWith(".tf"))
    .sort();
  const entries = await Promise.all(
    names.map(
      async (name) =>
        [name, await readFile(join(stackDirectory, name), "utf8")] as const,
    ),
  );
  return Object.fromEntries(entries);
}

async function configuration(): Promise<string> {
  return Object.values(await stackFiles()).join("\n");
}

async function readme(): Promise<string> {
  return readFile(join(stackDirectory, "README.md"), "utf8");
}

async function only(type: string): Promise<Block> {
  const found = blocks(await configuration()).filter(
    (block) => block.kind === "resource" && block.labels[0] === type,
  );
  assert.equal(found.length, 1, `exactly one ${type}`);
  const [block] = found;
  assert.ok(block);
  return block;
}

test("the stack declares only the account id as a run-time value, with no default", async () => {
  const variables = blocks(await configuration()).filter(
    (block) => block.kind === "variable",
  );
  assert.deepEqual(
    variables.map((block) => block.labels[0]),
    ["cloudflare_account_id"],
  );
  for (const variable of variables) {
    assert.doesNotMatch(variable.body, /^\s*default\s*=/m);
  }
});

test("the backup bucket is created in the run-time account and carries prevent_destroy, so a plan never deletes the backups", async () => {
  const bucket = await only("cloudflare_r2_bucket");
  assert.equal(
    attribute(bucket.body, "account_id"),
    "var.cloudflare_account_id",
  );
  assert.equal(attribute(bucket.body, "name"), '"kore-backups"');
  assert.match(
    bucket.body,
    /lifecycle\s*\{[^}]*prevent_destroy\s*=\s*true[^}]*\}/,
  );
});

test("the lock and the lifecycle rules apply to the backup bucket itself", async () => {
  for (const type of [
    "cloudflare_r2_bucket_lock",
    "cloudflare_r2_bucket_lifecycle",
  ]) {
    const block = await only(type);
    assert.equal(
      attribute(block.body, "account_id"),
      "var.cloudflare_account_id",
      type,
    );
    assert.equal(
      attribute(block.body, "bucket_name"),
      "cloudflare_r2_bucket.backups.name",
      type,
    );
  }
});

test("every object is locked by age for all but the last of its fourteen days, so the box's key cannot delete or overwrite a newer backup", async () => {
  const lock = await only("cloudflare_r2_bucket_lock");
  assert.equal(attribute(lock.body, "enabled"), "true");
  assert.equal(attribute(lock.body, "prefix"), '""');
  assert.equal(attribute(lock.body, "type"), '"Age"');
  assert.equal(
    seconds(lock.body, "max_age_seconds"),
    (keptDailyBackups - 1) * day,
  );
});

test("the lifecycle deletes an object after fourteen days, once its lock has ended, and aborts stale multipart uploads", async () => {
  const lock = await only("cloudflare_r2_bucket_lock");
  const lifecycle = await only("cloudflare_r2_bucket_lifecycle");
  const deletion =
    /delete_objects_transition\s*=\s*\{[\s\S]*?max_age\s*=\s*(\d+)/.exec(
      lifecycle.body,
    )?.[1];
  assert.ok(deletion, "a delete_objects_transition with an age");
  assert.equal(Number(deletion), keptDailyBackups * day);
  assert.ok(
    Number(deletion) > seconds(lock.body, "max_age_seconds"),
    "the deletion age must be longer than the lock age",
  );
  assert.match(lifecycle.body, /abort_multipart_uploads_transition\s*=/);
  assert.equal(attribute(lifecycle.body, "prefix"), '""');
});

test("no resource or data source names a token, so no credential enters the local state", async () => {
  const names = blocks(await configuration())
    .filter((block) => block.kind === "resource" || block.kind === "data")
    .map((block) => block.labels[0] ?? "")
    .filter((label) => /token|credential|key/i.test(label));
  assert.deepEqual(names, []);
});

test("the Cloudflare provider is pinned to the version the zone stack and the compatibility matrix use", async () => {
  const provider =
    /source\s*=\s*"cloudflare\/cloudflare"\s*\n\s*version\s*=\s*"([^"]+)"/.exec(
      (await stackFiles())["versions.tf"] ?? "",
    )?.[1];
  assert.equal(provider, "5.29.0");
});

test("no account id, token, domain or address is written in the stack or its runbook", async () => {
  const files = { ...(await stackFiles()), "README.md": await readme() };
  for (const [name, text] of Object.entries(files)) {
    assert.doesNotMatch(text, /\b[0-9a-f]{32}\b/, name);
    assert.doesNotMatch(text, /\b\d{1,3}(?:\.\d{1,3}){3}\b/, name);
  }
  const hostnames = Object.values(await stackFiles()).flatMap((text) =>
    [...text.matchAll(/"([^"]*)"/g)].flatMap(
      (literal) => literal[1]?.match(/\b(?:[a-z0-9-]+\.)+[a-z]{2,}\b/g) ?? [],
    ),
  );
  assert.deepEqual(hostnames, []);
});

test("the runbook names the token scope, that a person applies it, and how to recover lost state by import", async () => {
  const runbook = await readme();
  assert.match(runbook, /Workers R2\s+Storage/);
  assert.match(runbook, /never\s+by\s+CI\s+or\s+an\s+agent/);
  assert.match(runbook, /tofu\s+import/);
  assert.match(runbook, /public\s+facts/);
});
