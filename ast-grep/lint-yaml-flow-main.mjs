import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import * as prettier from "../tools/harness/node_modules/prettier/index.mjs";
import { fixMultilineFlow, multilineFlow } from "./lint-yaml-flow.mjs";

const exemptions = JSON.parse(
  readFileSync(new URL("./yaml-flow-exemptions.json", import.meta.url), "utf8"),
);
const renderedFixture = /^tools\/kore\/.*\/fixtures\//u;
const args = process.argv.slice(2).filter((argument) => argument !== "--");
const fix = args.includes("--fix");
const requested = args.filter((argument) => argument !== "--fix");
const files =
  requested.length > 0
    ? requested
    : execFileSync("git", ["ls-files", "-z", "*.yaml", "*.yml"], {
        encoding: "utf8",
      })
        .split("\0")
        .filter(Boolean);

let total = 0;
const unparsed = [];
for (const file of files) {
  const path = relative(process.cwd(), resolve(file));
  if (renderedFixture.test(path) || Object.hasOwn(exemptions, path)) continue;
  const { ignored } = await prettier.getFileInfo(file, {
    ignorePath: ".prettierignore",
  });
  if (ignored) continue;
  let text = readFileSync(file, "utf8");
  const config = await prettier.resolveConfig(file);
  try {
    if (fix) {
      const fixed = await fixMultilineFlow(text, config);
      if (fixed !== text) writeFileSync(file, fixed);
      text = fixed;
    }
    for (const { line, column, kind } of await multilineFlow(text, config)) {
      total += 1;
      console.log(
        `${file}:${line}:${column} ${kind} formats to more than one line; use block style`,
      );
    }
  } catch (error) {
    if (error.name !== "SyntaxError")
      throw new Error(`${file}: ${error.message}`, { cause: error });
    unparsed.push(file);
  }
}
for (const file of unparsed)
  console.error(`${file}: skipped, not plain YAML (a Helm template?)`);
console.error(
  `${total} found in ${files.length} files, ${unparsed.length} skipped`,
);
process.exitCode = total > 0 ? 1 : 0;
