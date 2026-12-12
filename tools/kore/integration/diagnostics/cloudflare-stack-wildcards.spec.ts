import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const root = await findRoot();
const stackDirectory = join(root, "infra/tofu/stacks/cloudflare");

async function stackText(): Promise<string> {
  const names = (await readdir(stackDirectory))
    .filter((name) => name.endsWith(".tf"))
    .sort();
  const texts = await Promise.all(
    names.map((name) => readFile(join(stackDirectory, name), "utf8")),
  );
  return texts.join("\n");
}

function blockBody(text: string, header: string): string {
  const start = text.indexOf(`${header} {`);
  assert.notEqual(
    start,
    -1,
    `No block \`${header}\` in the stack. Declare it under infra/tofu/stacks/cloudflare.`,
  );
  const end = text.indexOf("\n}", start);
  return text.slice(start + header.length + 2, end);
}

function attribute(body: string, name: string): string | undefined {
  return new RegExp(`^\\s*${name}\\s*=\\s*(.+?)\\s*$`, "m").exec(body)?.[1];
}

test("the three run-time values have no default, so each one is supplied at run time", async () => {
  const text = await stackText();
  for (const name of [
    "cloudflare_account_id",
    "platform_domain",
    "public_ipv4",
  ]) {
    assert.doesNotMatch(
      blockBody(text, `variable "${name}"`),
      /^\s*default\s*=/m,
      `${name} must have no default; the run-time value supplies it`,
    );
  }
});

test("the stack declares the three run-time values and the two label values, and no other variable", async () => {
  const names = [...(await stackText()).matchAll(/^variable "([^"]+)"/gm)].map(
    (match) => match[1] ?? "",
  );
  assert.deepEqual(names.sort(), [
    "cloudflare_account_id",
    "nonprod_label",
    "platform_domain",
    "public_ipv4",
    "suborg_label",
  ]);
});

test("the nonprod and suborg labels default to nonprod and platform, so the wildcard names need no run-time value", async () => {
  const text = await stackText();
  assert.equal(
    attribute(blockBody(text, 'variable "nonprod_label"'), "default"),
    '"nonprod"',
  );
  assert.equal(
    attribute(blockBody(text, 'variable "suborg_label"'), "default"),
    '"platform"',
  );
});

test("each label value validates itself as one lowercase DNS label, and its refusal names the value", async () => {
  const text = await stackText();
  for (const name of ["nonprod_label", "suborg_label"]) {
    const body = blockBody(text, `variable "${name}"`);
    assert.match(body, /^\s*validation\s*\{/m, name);
    assert.match(
      body,
      new RegExp(
        `error_message\\s*=\\s*"${name} must be one lowercase DNS label`,
      ),
      name,
    );
  }
});

test("one wildcard A record sits at each depth under the platform domain, each publishing the run-time address", async () => {
  const text = await stackText();
  const wildcards: Record<string, string> = {
    wildcard_platform: '"*.${var.suborg_label}"',
    wildcard_nonprod: '"*.${var.nonprod_label}"',
    wildcard_platform_nonprod: '"*.${var.suborg_label}.${var.nonprod_label}"',
  };
  for (const [resource, name] of Object.entries(wildcards)) {
    const body = blockBody(
      text,
      `resource "cloudflare_dns_record" "${resource}"`,
    );
    assert.equal(attribute(body, "name"), name, resource);
    assert.equal(attribute(body, "type"), '"A"', resource);
    assert.equal(attribute(body, "content"), "var.public_ipv4", resource);
    assert.equal(attribute(body, "ttl"), "300", resource);
    assert.equal(attribute(body, "proxied"), "false", resource);
    assert.equal(
      attribute(body, "zone_id"),
      "cloudflare_zone.platform.id",
      resource,
    );
  }
});

test("the wildcard record names output lists each wildcard record, in the order the records are declared", async () => {
  const body = blockBody(await stackText(), 'output "wildcard_record_names"');
  assert.match(
    body,
    /value\s*=\s*\[\s*cloudflare_dns_record\.wildcard_platform\.name,\s*cloudflare_dns_record\.wildcard_nonprod\.name,\s*cloudflare_dns_record\.wildcard_platform_nonprod\.name,?\s*\]/,
  );
});

test("the runbook names each wildcard record, says nonprod names share the ingress address because one host routes by SNI, and imports the wildcards on recovery", async () => {
  const runbook = await readFile(join(stackDirectory, "README.md"), "utf8");
  assert.match(runbook, /\*\.platform\.nonprod/);
  assert.match(runbook, /\*\.nonprod/);
  assert.match(runbook, /\*\.platform/);
  assert.match(runbook, /SNI/);
  assert.match(runbook, /cloudflare_dns_record\.wildcard_platform_nonprod/);
  assert.match(runbook, /cloudflare_dns_record\.wildcard_nonprod/);
  assert.match(runbook, /cloudflare_dns_record\.wildcard_platform\b/);
});
