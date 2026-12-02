import { basename, extname } from "node:path";

export const enforce = false;

const astGrepExtensions = new Set([
  ".ts",
  ".mts",
  ".cts",
  ".tsx",
  ".js",
  ".mjs",
  ".cjs",
  ".kt",
  ".kts",
  ".sh",
  ".tf",
  ".hcl",
  ".yaml",
  ".yml",
  ".json",
]);
const astGrepNames = new Set([".manifest"]);
const yamlExtensions = new Set([".yaml", ".yml"]);
const shellShebang = /^#!.*\b(?:ba|da|z)?sh\b/u;

function classify(path, deps) {
  if (deps.isSymlink(path)) return { kind: "skip" };
  const extension = extname(path);
  if (extension.toLowerCase() === ".md") return { kind: "skip" };
  const lineStart = () => {
    const found = deps.lineStart(path);
    return found ? { kind: "lineStart", found } : undefined;
  };
  if (yamlExtensions.has(extension)) {
    return lineStart() ?? { kind: "astGrep" };
  }
  if (astGrepExtensions.has(extension) || astGrepNames.has(basename(path)))
    return { kind: "astGrep" };
  const lineStartMatch = lineStart();
  if (lineStartMatch) return lineStartMatch;
  if (extension === "" && shellShebang.test(deps.readHead(path))) {
    return { kind: "astGrep" };
  }
  return { kind: "uncovered" };
}

function parseAstGrep(output) {
  return output
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => JSON.parse(line));
}

function addMatches(languages, language, file, lines) {
  if (lines.length === 0) return;
  const entry = (languages[language] ??= { matches: 0, files: {} });
  entry.matches += lines.length;
  entry.files[file] = [...(entry.files[file] ?? []), ...lines].sort(
    (a, b) => a - b,
  );
}

export function lintComments({
  files,
  tracked,
  deps,
  exemptions,
  enforce: enforcing = enforce,
}) {
  const paths = (files ?? tracked()).filter(
    (path) => !Object.hasOwn(exemptions, path),
  );
  const astGrepFiles = [];
  const languages = {};
  const uncovered = [];
  for (const path of paths) {
    const target = classify(path, deps);
    if (target.kind === "astGrep") astGrepFiles.push(path);
    if (target.kind === "uncovered") uncovered.push(path);
    if (target.kind === "lineStart") {
      const { language, lines } = target.found;
      addMatches(languages, language, path, lines);
    }
  }
  if (astGrepFiles.length > 0) {
    for (const found of parseAstGrep(deps.runAstGrep(astGrepFiles))) {
      addMatches(languages, found.language, found.file, [
        found.range.start.line + 1,
      ]);
    }
  }
  const total = Object.values(languages).reduce(
    (sum, { matches }) => sum + matches,
    0,
  );
  return {
    report: {
      mode: enforcing ? "enforce" : "audit",
      total,
      languages: Object.fromEntries(
        Object.entries(languages).sort(([a], [b]) => a.localeCompare(b)),
      ),
      uncovered: uncovered.sort(),
    },
    exitCode: enforcing && total > 0 ? 1 : 0,
  };
}
