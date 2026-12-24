import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const root = await findRoot();
const stackDirectory = join(root, "infra/tofu/stacks/backup-bucket");
const day = 86_400;
const keptDailyBackups = 14;
const buckets = [
  { label: "backups", name: "kore-backups" },
  { label: "nonprod_backups", name: "kore-backups-nonprod" },
  { label: "stage_ledger", name: "kore-stage-ledger" },
  { label: "flagger_backups", name: "kore-flagger-backups" },
];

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

async function resources(type: string): Promise<Block[]> {
  return blocks(await configuration()).filter(
    (block) => block.kind === "resource" && block.labels[0] === type,
  );
}

async function named(type: string, label: string): Promise<Block> {
  const found = (await resources(type)).filter(
    (block) => block.labels[1] === label,
  );
  assert.equal(found.length, 1, `exactly one ${type} named ${label}`);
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

test("the stack declares exactly four buckets, the database backups, the nonprod database backups, the stage-ledger copy and the Flagger backups, and no other", async () => {
  const names = (await resources("cloudflare_r2_bucket")).map((block) =>
    attribute(block.body, "name"),
  );
  const expected = buckets.map((bucket) => `"${bucket.name}"`);
  assert.deepEqual(
    names.sort((left, right) => (left ?? "").localeCompare(right ?? "")),
    expected.sort((left, right) => left.localeCompare(right)),
  );
});

test.each(buckets)(
  "the $name bucket is created in the run-time account and carries prevent_destroy, so a plan never deletes it",
  async ({ label, name }) => {
    const bucket = await named("cloudflare_r2_bucket", label);
    assert.equal(
      attribute(bucket.body, "account_id"),
      "var.cloudflare_account_id",
    );
    assert.equal(attribute(bucket.body, "name"), `"${name}"`);
    assert.match(
      bucket.body,
      /lifecycle\s*\{[^}]*prevent_destroy\s*=\s*true[^}]*\}/,
    );
  },
);

test("no bucket names a jurisdiction, so R2 chooses the location of each one", async () => {
  assert.doesNotMatch(await configuration(), /jurisdiction/);
});

test.each(buckets)(
  "the lock and the lifecycle rules apply to the $name bucket itself",
  async ({ label }) => {
    for (const type of [
      "cloudflare_r2_bucket_lock",
      "cloudflare_r2_bucket_lifecycle",
    ]) {
      const block = await named(type, label);
      assert.equal(
        attribute(block.body, "account_id"),
        "var.cloudflare_account_id",
        type,
      );
      assert.equal(
        attribute(block.body, "bucket_name"),
        `cloudflare_r2_bucket.${label}.name`,
        type,
      );
    }
  },
);

test.each(buckets)(
  "every object in the $name bucket is locked by age for all but the last of its fourteen days, so no key can delete or overwrite a newer copy",
  async ({ label }) => {
    const lock = await named("cloudflare_r2_bucket_lock", label);
    assert.equal(attribute(lock.body, "enabled"), "true");
    assert.equal(attribute(lock.body, "prefix"), '""');
    assert.equal(attribute(lock.body, "type"), '"Age"');
    assert.equal(
      seconds(lock.body, "max_age_seconds"),
      (keptDailyBackups - 1) * day,
    );
  },
);

test.each(buckets)(
  "the lifecycle deletes each object in the $name bucket after fourteen days, once its lock has ended, and aborts stale multipart uploads",
  async ({ label }) => {
    const lock = await named("cloudflare_r2_bucket_lock", label);
    const lifecycle = await named("cloudflare_r2_bucket_lifecycle", label);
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
  },
);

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

test.each(buckets)(
  "the runbook gives the import step that recovers the $name bucket after a state loss",
  async ({ label, name }) => {
    const runbook = await readme();
    assert.match(
      runbook,
      new RegExp(
        `tofu import cloudflare_r2_bucket\\.${label} '<account_id>/${name}/default'`,
      ),
    );
  },
);

test("the runbook states the free storage of the account and the monthly spend ceiling, so a person watches the size", async () => {
  const runbook = await readme();
  assert.match(runbook, /10 GB/);
  assert.match(runbook, /1 US dollar each month/);
});
