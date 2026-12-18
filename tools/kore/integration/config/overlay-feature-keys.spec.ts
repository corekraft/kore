import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { exists, findRoot } from "../../src/config/index.js";

const overlaysDirectory = "infra/environments";
const overlayFile = "environment.yaml";

export function duplicateFeatureNames(text: string): string[] {
  const body = featuresMapBody(text);
  const counts = new Map<string, number>();
  const key = /"([^"]+)"\s*:/y;
  let depth = 0;
  for (let index = 0; index < body.length; index += 1) {
    const character = body[index];
    if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
    } else if (character === '"' && depth === 1) {
      key.lastIndex = index;
      const match = key.exec(body);
      if (match?.[1] !== undefined) {
        counts.set(match[1], (counts.get(match[1]) ?? 0) + 1);
        index += match[0].length - 1;
      }
    }
  }
  return [...counts].filter(([, count]) => count > 1).map(([name]) => name);
}

function featuresMapBody(text: string): string {
  const key = text.indexOf('"features"');
  if (key === -1) {
    return "";
  }
  const open = text.indexOf("{", key);
  if (open === -1) {
    throw new Error(
      'the "features" key has no opening brace; write its flags as an object',
    );
  }
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === "{") {
      depth += 1;
    } else if (text[index] === "}") {
      depth -= 1;
      if (depth === 0) {
        return text.slice(open, index + 1);
      }
    }
  }
  throw new Error(
    'the "features" map has no closing brace; close it so each flag can be read',
  );
}

async function overlayNames(root: string): Promise<string[]> {
  const entries = await readdir(join(root, overlaysDirectory), {
    withFileTypes: true,
  });
  const names: string[] = [];
  for (const entry of entries) {
    if (
      entry.isDirectory() &&
      (await exists(join(root, overlaysDirectory, entry.name, overlayFile)))
    ) {
      names.push(entry.name);
    }
  }
  return names;
}

test("refuses a features map that names one flag twice", () => {
  const text = [
    "{",
    '  "features":',
    "    {",
    '      "gh-reader-wrapper": false,',
    '      "owner-writer": true,',
    '      "gh-reader-wrapper": true',
    "    }",
    "}",
  ].join("\n");
  assert.deepEqual(duplicateFeatureNames(text), ["gh-reader-wrapper"]);
});

test("refuses an inline features map that names one flag twice", () => {
  const text =
    '{ "features": { "gh-reader-wrapper": false, "gh-reader-wrapper": true } }';
  assert.deepEqual(duplicateFeatureNames(text), ["gh-reader-wrapper"]);
});

test("accepts a features map that names each flag once", () => {
  const text =
    '{ "features": { "gh-reader-wrapper": true, "owner-writer": true } }';
  assert.deepEqual(duplicateFeatureNames(text), []);
});

test("ignores a name that repeats outside the features map", () => {
  const text =
    '{ "services": { "gh-reader-wrapper": 1, "gh-reader-wrapper": 2 }, "features": { "owner-writer": true } }';
  assert.deepEqual(duplicateFeatureNames(text), []);
});

test("keeps the features map of every overlay free of a flag name that appears twice", async () => {
  const root = await findRoot();
  const overlays = await overlayNames(root);
  assert.ok(
    overlays.includes("local"),
    `no overlay found under ${overlaysDirectory}; each overlay needs an ${overlayFile}`,
  );
  const repeated: Record<string, string[]> = {};
  for (const overlay of overlays) {
    const text = await readFile(
      join(root, overlaysDirectory, overlay, overlayFile),
      "utf8",
    );
    const names = duplicateFeatureNames(text);
    if (names.length > 0) {
      repeated[overlay] = names;
    }
  }
  assert.deepEqual(
    repeated,
    {},
    "a features map names a flag twice; both readers keep the last value, so delete the earlier entry of each flag listed here",
  );
});
