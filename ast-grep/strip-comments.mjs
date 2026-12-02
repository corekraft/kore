import { execFileSync } from "node:child_process";
import {
  lstatSync,
  readdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { lintComments } from "./lint-comments.mjs";
import { scanLineStartComments } from "./rules/line-start-comments.mjs";

const exemptions = JSON.parse(
  readFileSync(new URL("./exemptions.json", import.meta.url), "utf8"),
);
const scanOptions = [
  "scan",
  "--warning",
  ...["hidden", "dot", "exclude", "global", "vcs"].flatMap((kind) => [
    "--no-ignore",
    kind,
  ]),
];

function run(command, args) {
  return execFileSync(command, args, { encoding: "utf8", maxBuffer: 1 << 28 });
}

function emptyFixRules() {
  const directory = new URL("./rules/", import.meta.url);
  return readdirSync(directory)
    .filter((name) => name.endsWith(".yml"))
    .map(
      (name) =>
        `${readFileSync(new URL(name, directory), "utf8").trimEnd()}\nfix: ""\n`,
    )
    .join("---\n");
}

function emptiedLines(matches) {
  const positions = new Set();
  let deleted = 0;
  for (const { start, end } of matches.sort((a, b) => a.start - b.start)) {
    positions.add(start - deleted);
    deleted += end - start;
  }
  return positions;
}

function removeEmptiedLines(source, positions) {
  const lines = source.toString("utf8").match(/[^\n]*\n|[^\n]+$/gu) ?? [];
  const offsets = [...positions];
  let start = 0;
  let index = 0;
  return lines
    .filter((line) => {
      const end = start + Buffer.byteLength(line);
      const touched = offsets[index] < end;
      while (offsets[index] < end) index++;
      start = end;
      return !touched || line.trim() !== "";
    })
    .join("");
}

function stripAstComments(files, changed) {
  if (files.length === 0) return;
  const ruleOptions = [...scanOptions, "--inline-rules", emptyFixRules()];
  for (let start = 0; start < files.length; start += 500) {
    const chunk = files.slice(start, start + 500);
    const output = run("ast-grep", [
      ...ruleOptions,
      "--json=stream",
      "--",
      ...chunk,
    ]);
    const matches = new Map();
    for (const row of output.split("\n").filter(Boolean)) {
      const match = JSON.parse(row);
      const ranges = matches.get(match.file) ?? [];
      ranges.push(match.replacementOffsets);
      matches.set(match.file, ranges);
    }
    if (matches.size === 0) continue;
    run("ast-grep", [...ruleOptions, "--update-all", "--", ...matches.keys()]);
    for (const [path, ranges] of matches) {
      const source = readFileSync(path);
      const cleaned = removeEmptiedLines(source, emptiedLines(ranges));
      if (cleaned !== source.toString("utf8")) writeFileSync(path, cleaned);
      changed.add(path);
    }
  }
}

function stripLineStartComments(path, { source, language, lines }) {
  const sourceLines = source.split(/(?<=\n)/u);
  const matches = new Set(lines);
  const closing = language === "Jinja" ? /#\}/u : /\*\/(?:\s+-)?\}\}/u;
  let output = "";
  for (let index = 0; index < sourceLines.length; index++) {
    const line = sourceLines[index];
    if (!matches.has(index + 1)) {
      output += line;
      continue;
    }
    const text = line.trimStart();
    if (language !== "Jinja" && !(language === "Helm" && text.startsWith("{{")))
      continue;
    const openingLine = index + 1;
    let tail = text;
    let end = closing.exec(tail);
    while (!end && ++index < sourceLines.length) {
      tail = sourceLines[index];
      end = closing.exec(tail);
    }
    if (!end)
      throw new Error(`Unclosed ${language} comment: ${path}:${openingLine}`);
    const suffix = tail.slice(end.index + end[0].length);
    if (suffix.trim())
      output += line.slice(0, line.length - text.length) + suffix;
  }
  return output;
}

function stripComments(files) {
  const changed = new Set();
  const helm = new Set();
  const lineStarts = new Map();
  const cwd = realpathSync(process.cwd());
  lintComments({
    files,
    exemptions,
    deps: {
      isSymlink: (path) => {
        const stat = lstatSync(path);
        if (stat.isSymbolicLink()) return true;
        if (!stat.isFile() || realpathSync(path) !== resolve(cwd, path)) {
          throw new Error(
            `Expected a regular file inside this worktree: ${path}`,
          );
        }
        return false;
      },
      readHead: (path) => readFileSync(path, "utf8").slice(0, 128),
      lineStart: (path) => {
        const source = readFileSync(path, "utf8");
        const found = scanLineStartComments(path, source);
        if (found?.lines.length) lineStarts.set(path, { source, ...found });
        return found;
      },
      runAstGrep: (paths) => {
        stripAstComments(paths, changed);
        return "";
      },
    },
  });
  for (const [path, found] of lineStarts) {
    writeFileSync(path, stripLineStartComments(path, found));
    changed.add(path);
    if (found.language === "Helm") helm.add(path);
  }
  const formattable = [...changed].filter((path) => !helm.has(path));
  for (let start = 0; start < formattable.length; start += 500) {
    run("mise", [
      "run",
      "format",
      "--ignore-unknown",
      "--ignore-path",
      ".prettierignore",
      "--",
      ...formattable.slice(start, start + 500),
    ]);
  }
}

const args = process.argv.slice(2);
if (args.length === 0) {
  throw new Error(
    "Usage: mise exec -- node ast-grep/strip-comments.mjs --all | <file>...",
  );
}
const files =
  args.length === 1 && args[0] === "--all"
    ? run("git", ["ls-files", "-z"]).split("\0").filter(Boolean)
    : args;
stripComments([
  ...new Set(
    files.map((path) => {
      const file = relative(process.cwd(), resolve(path));
      if (
        !file ||
        isAbsolute(file) ||
        file === ".." ||
        file.startsWith("../")
      ) {
        throw new Error(`Expected a file inside this worktree: ${path}`);
      }
      return file;
    }),
  ),
]);
