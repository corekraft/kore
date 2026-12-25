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

const operatorTokenLine = /^ *token +=\x20var\.operator_token$/m;
const operatorTokenDeclaration = /variable\s+"?operator_token"?\s*\{/g;
const exactOperatorTokenBlock =
  /^variable "?operator_token"? \{\n  description = "[^"\\$\n]*"\n  type        = string\n  sensitive   = true\n  ephemeral   = true\n\}$/m;
const credentialShape = /(access_key|secret_key|token|password)\s*=/i;

function operatorTokenAllowed(stack: string, text: string): boolean {
  const declarations = [...text.matchAll(operatorTokenDeclaration)].length;
  return (
    stack === "credential-provider" &&
    !text.includes("/*") &&
    declarations === 1 &&
    exactOperatorTokenBlock.test(text)
  );
}

function credentialMaterialFindings(stack: string, text: string): string[] {
  const allowed = operatorTokenAllowed(stack, text);
  const rest = allowed ? text.replace(operatorTokenLine, "#") : text;
  const match = credentialShape.exec(rest);
  if (match === null) {
    return [];
  }
  if (allowed) {
    return [
      `Found "${match[0]}" in ${stack} beyond the one allowed line token = var.operator_token. Remove it.`,
    ];
  }
  if (operatorTokenLine.test(text)) {
    return [
      `The line token = var.operator_token is allowed only in the credential-provider stack, and only when that stack declares operator_token once, as one block: description, type, sensitive and ephemeral, with no default, and no block comment. Fix ${stack}, or remove the line.`,
    ];
  }
  return [
    `"${match[0]}" in ${stack} carries credential material. Remove it. The only allowed credential line is token = var.operator_token in the credential-provider stack.`,
  ];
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
    const findings = credentialMaterialFindings(
      stack,
      await configuration(stack),
    );
    assert.deepEqual(findings, [], findings.join("\n"));
  });
});

const variable = [
  'variable "operator_token" {',
  '  description = "The operator token that applies the stack."',
  "  type        = string",
  "  sensitive   = true",
  "  ephemeral   = true",
  "}",
].join("\n");
const line = "  token   = var.operator_token";
const sample = `${variable}\nprovider "vault" {\n${line}\n}\n`;
const provider = "credential-provider";

describe("the credential material check accepts the declaration and refuses its shape", () => {
  test("accepts the operator token line in the credential-provider stack", () => {
    assert.deepEqual(credentialMaterialFindings(provider, sample), []);
  });

  test("refuses a credential name and its equals sign on two lines", () => {
    const split = sample.replace(line, "  token\n    = var.operator_token");
    const findings = credentialMaterialFindings(provider, split);
    assert.equal(findings.length, 1, findings.join("\n"));
  });

  test("refuses a default that follows a closing brace in the description", () => {
    const braced = [
      'variable "operator_token" {',
      "  sensitive   = true",
      "  ephemeral   = true",
      '  description = "The } ends a block here."',
      '  default     = "made-up-value"',
      "}",
    ].join("\n");
    const findings = credentialMaterialFindings(
      provider,
      sample.replace(variable, braced),
    );
    assert.equal(findings.length, 1, findings.join("\n"));
  });

  test("refuses a second operator_token declaration", () => {
    const findings = credentialMaterialFindings(
      provider,
      `${sample}\n${variable}\n`,
    );
    assert.equal(findings.length, 1, findings.join("\n"));
  });

  test("refuses a block comment that holds the declaration or splits its header", () => {
    const commented = `/*\n${variable}\n*/\nprovider "vault" {\n${line}\n}\n`;
    const commentedFindings = credentialMaterialFindings(provider, commented);
    assert.equal(commentedFindings.length, 1, commentedFindings.join("\n"));

    const split = variable.replace(
      'variable "operator_token"',
      'variable /* note */ "operator_token"',
    );
    const splitFindings = credentialMaterialFindings(
      provider,
      `${sample}\n${split}\n`,
    );
    assert.equal(splitFindings.length, 1, splitFindings.join("\n"));
  });

});

describe("the credential material check refuses each change to the allowed line", () => {
  test("refuses a literal in the operator token line", () => {
    const literal = line.replace("var.operator_token", '"made-up-value"');
    const findings = credentialMaterialFindings(
      provider,
      sample.replace(line, literal),
    );
    assert.equal(findings.length, 1, findings.join("\n"));
  });

  test("refuses another variable in the operator token line", () => {
    const other = line.replace("var.operator_token", "var.other_token");
    const findings = credentialMaterialFindings(
      provider,
      sample.replace(line, other),
    );
    assert.equal(findings.length, 1, findings.join("\n"));
  });

  test("refuses the operator token line in another stack", () => {
    const findings = credentialMaterialFindings("managed-example", sample);
    assert.equal(findings.length, 1, findings.join("\n"));
  });

  test("refuses the operator token line more than once", () => {
    const findings = credentialMaterialFindings(provider, `${sample}${line}\n`);
    assert.equal(findings.length, 1, findings.join("\n"));
  });

  test("refuses a default on the operator token variable", () => {
    const withDefault = sample.replace(
      "  ephemeral   = true",
      '  ephemeral   = true\n  default     = "made-up-value"',
    );
    const findings = credentialMaterialFindings(provider, withDefault);
    assert.equal(findings.length, 1, findings.join("\n"));
  });

  test.each(["ephemeral", "sensitive"])(
    "refuses an operator token variable without %s = true",
    (attribute) => {
      const without = sample.replace(`  ${attribute}   = true\n`, "");
      const findings = credentialMaterialFindings(provider, without);
      assert.equal(findings.length, 1, findings.join("\n"));
    },
  );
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
