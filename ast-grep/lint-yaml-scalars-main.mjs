import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { findUnquotedWords } from "./lint-yaml-scalars.mjs";

const args = process.argv.slice(2).filter((argument) => argument !== "--");
const files =
  args.length > 0
    ? args
    : execFileSync("git", ["ls-files", "-z", "--", "infra/services"], {
        encoding: "utf8",
      })
        .split("\0")
        .filter((file) => /\.ya?ml$/u.test(file));

let total = 0;
let broken = 0;
for (const file of files) {
  const text = readFileSync(file, "utf8");
  let found;
  try {
    found = findUnquotedWords(text);
  } catch (error) {
    broken += 1;
    console.error(
      `${file}: not valid YAML, so its scalars cannot be checked: ${error.message}`,
    );
    continue;
  }
  for (const { line, column, word, kind } of found) {
    total += 1;
    console.log(
      `${file}:${line}:${column} ${word} is a plain ${kind} that YAML 1.1 readers, such as the platform, read as a boolean or null. Put it in quotes: "${word}"`,
    );
  }
}
console.error(
  `${total} found in ${files.length} files, ${broken} not valid YAML`,
);
process.exitCode = total + broken > 0 ? 1 : 0;
