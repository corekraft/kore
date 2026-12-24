import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, test } from "vitest";
import { findRoot } from "../../src/config/index.js";

const root = await findRoot();
const stacksDirectory = join(root, "infra/tofu/stacks");
const stacks = (await readdir(stacksDirectory, { withFileTypes: true }))
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name)
  .sort();

async function configuration(stack: string): Promise<string> {
  const directory = join(stacksDirectory, stack);
  const files = (await readdir(directory)).filter((name) =>
    name.endsWith(".tf"),
  );
  const texts = await Promise.all(
    files.map((name) => readFile(join(directory, name), "utf8")),
  );
  return texts.join("\n");
}

const exact = /^\d+\.\d+\.\d+$/;

function providerBlocks(text: string): string[] {
  const blocks: string[] = [];
  for (const match of text.matchAll(/required_providers\s*\{/g)) {
    const open = (match.index ?? 0) + match[0].length - 1;
    let depth = 0;
    for (let index = open; index < text.length; index += 1) {
      if (text[index] === "{") {
        depth += 1;
      }
      if (text[index] === "}") {
        depth -= 1;
      }
      if (depth === 0) {
        blocks.push(text.slice(open + 1, index));
        break;
      }
    }
  }
  return blocks;
}

test("the managed-example stack is a real stack, not a placeholder", () => {
  assert.ok(stacks.includes("managed-example"));
});

describe.each(stacks)("stack %s", (stack) => {
  test("pins OpenTofu to the version mise installs", async () => {
    const text = await configuration(stack);
    const required = /required_version\s*=\s*"([^"]+)"/.exec(text)?.[1];
    const mise = await readFile(join(root, ".mise.toml"), "utf8");
    const pinned = /^opentofu\s*=\s*"([^"]+)"/m.exec(mise)?.[1];
    assert.ok(required, "required_version is missing");
    assert.equal(required, pinned);
  });

  test("pins every provider to an exact version", async () => {
    const text = await configuration(stack);
    const versions = providerBlocks(text).flatMap((block) =>
      [...block.matchAll(/\bversion\s*=\s*"([^"]*)"/g)].map(
        (match) => match[1] ?? "",
      ),
    );
    assert.ok(versions.length > 0, "no provider is declared");
    for (const version of versions) {
      assert.match(version, exact, `provider version "${version}" is a range`);
    }
  });

  test("declares no backend, so validation never reaches remote state", async () => {
    assert.doesNotMatch(await configuration(stack), /\bbackend\s+"/);
  });

  test("carries no credential material", async () => {
    assert.doesNotMatch(
      await configuration(stack),
      /(access_key|secret_key|token|password)\s*=/i,
    );
  });
});

describe("the tailnet stack", () => {
  test("names no removed machine and no tag only a removed machine carried, in its files or its README", async () => {
    const readme = await readFile(
      join(stacksDirectory, "tailnet", "README.md"),
      "utf8",
    );
    assert.doesNotMatch(
      `${await configuration("tailnet")}\n${readme}`,
      /kore-vps|kore-agents|tag:agents/,
    );
  });

  test("keeps the kore-epyc device read and the tag:vps it carries", async () => {
    const text = await configuration("tailnet");
    assert.match(text, /data "tailscale_device" "epyc"/);
    assert.match(text, /resource "tailscale_device_tags" "epyc"/);
    assert.match(text, /tags\s*=\s*\["tag:vps"\]/);
  });

  test("forgets the tag resources of the removed machines without destroying them", async () => {
    const text = await configuration("tailnet");
    for (const name of ["vps", "agents"]) {
      assert.match(
        text,
        new RegExp(
          `removed \\{\\s*from\\s*=\\s*tailscale_device_tags\\.${name}\\s*lifecycle \\{\\s*destroy\\s*=\\s*false`,
        ),
        `no removed block forgets tailscale_device_tags.${name} with destroy = false`,
      );
    }
  });
});
