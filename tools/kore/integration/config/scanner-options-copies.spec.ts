import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  PUBLISH,
  assertSameOptions,
  commandOf,
  historyArgs,
  optionsOf,
  repository,
  treeArgs,
} from "./secret-scanner-options-support.js";

async function sources(): Promise<{
  quoted: string[];
  script: string;
  scanTs: string;
}> {
  const root = await findRoot();
  const mise = await readFile(join(root, ".mise.toml"), "utf8");
  const block = mise.match(/\[tasks\.scan-secrets\]\n((?:(?!\[).*\n?)*)/)?.[1] ?? "";
  return {
    quoted: block.split("\n").filter((line) => line.trim().startsWith('"')),
    script: await readFile(join(root, "tools/kore/scripts/secret-history.sh"), "utf8"),
    scanTs: await readFile(join(root, "tools/harness/src/evidence/scan.ts"), "utf8"),
  };
}

function lineWith(lines: string[], text: string): string {
  const line = lines.find((candidate) => candidate.includes(text));
  assert.ok(line, `.mise.toml scan-secrets has a line that runs ${text}`);
  return line;
}

test("each option copy in the scanner options spec carries the options of its real source", async () => {
  const { quoted, script, scanTs } = await sources();
  const historyLine = lineWith(quoted, "secret-history.sh");
  const treeLine = lineWith(quoted, "trufflehog filesystem");
  const execs = script.split("\n").filter((line) => line.includes("exec trufflehog git"));
  const scanArgs = scanTs.match(/SCAN_ARGS = \[([\s\S]*?)\] as const/)?.[1] ?? "";
  const publishSource = [...scanArgs.matchAll(/"([^"]*)"/g)].map((match) => match[1] ?? "");
  const dir = await repository("notes.txt", "no secret here\n");
  assertSameOptions(
    "the history pass",
    optionsOf(historyArgs(dir)),
    optionsOf([...commandOf(historyLine), ...execs.flatMap((line) => line.split(/\s+/))]),
  );
  assertSameOptions(
    "the tree pass",
    optionsOf(await treeArgs("no secret here\n")),
    optionsOf(commandOf(treeLine)),
  );
  assertSameOptions("the publish scan", optionsOf(PUBLISH), optionsOf(publishSource));
});
