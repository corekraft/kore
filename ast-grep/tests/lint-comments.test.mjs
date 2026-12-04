import assert from "node:assert/strict";
import test from "node:test";
import { enforce, lintComments } from "../lint-comments.mjs";
import { scanLineStartComments } from "../rules/line-start-comments.mjs";

function match(file, line, language) {
  return JSON.stringify({ file, language, range: { start: { line } } });
}

function harness({
  astGrepOutput = "",
  lineStart = () => undefined,
  heads = {},
  symlinks = [],
  exemptions = {},
} = {}) {
  const astGrepCalls = [];
  const deps = {
    runAstGrep: (files) => {
      astGrepCalls.push(files);
      return astGrepOutput;
    },
    lineStart,
    readHead: (path) => heads[path] ?? "",
    isSymlink: (path) => symlinks.includes(path),
  };
  return { deps, exemptions, astGrepCalls };
}

test("reports matches per language and per file with one-based lines", () => {
  const { deps, exemptions } = harness({
    astGrepOutput: [
      match("a.ts", 0, "TypeScript"),
      match("a.ts", 4, "TypeScript"),
      match("b.yaml", 2, "Yaml"),
    ].join("\n"),
  });
  const { report } = lintComments({
    files: ["a.ts", "b.yaml"],
    deps,
    exemptions,
  });
  assert.deepEqual(report, {
    mode: "enforce",
    total: 3,
    languages: {
      TypeScript: { matches: 2, files: { "a.ts": [1, 5] } },
      Yaml: { matches: 1, files: { "b.yaml": [3] } },
    },
    uncovered: [],
  });
});

test("merges line-start matches into the same report", () => {
  const { deps, exemptions } = harness({
    lineStart: (path) =>
      path === "Dockerfile"
        ? { language: "Dockerfile", lines: [2, 7] }
        : undefined,
  });
  const { report } = lintComments({ files: ["Dockerfile"], deps, exemptions });
  assert.deepEqual(report.languages, {
    Dockerfile: { matches: 2, files: { Dockerfile: [2, 7] } },
  });
  assert.equal(report.total, 2);
});

test("scans a .manifest file with ast-grep", () => {
  const { deps, exemptions, astGrepCalls } = harness();
  const { report } = lintComments({
    files: ["bundle/.manifest"],
    deps,
    exemptions,
  });
  assert.deepEqual(astGrepCalls.flat(), ["bundle/.manifest"]);
  assert.deepEqual(report.uncovered, []);
});

test("lists a file no rule covers and no exemption names", () => {
  const { deps, exemptions } = harness();
  const { report } = lintComments({
    files: ["a.toml", "notes.md", "z.ts"],
    deps,
    exemptions,
  });
  assert.deepEqual(report.uncovered, ["a.toml"]);
});

test("does not list an exempt path, and never scans it", () => {
  const { deps, astGrepCalls } = harness();
  const { report } = lintComments({
    files: ["patch.diff", "vendored/x.ts"],
    deps,
    exemptions: { "patch.diff": "patch", "vendored/x.ts": "vendored" },
  });
  assert.deepEqual(report.uncovered, []);
  assert.deepEqual(astGrepCalls.flat(), []);
});

test("an exemption names an exact path, not a pattern", () => {
  const { deps } = harness();
  const { report } = lintComments({
    files: ["dir/a.cfg", "dir/b.cfg"],
    deps,
    exemptions: { "dir/*.cfg": "glob" },
  });
  assert.deepEqual(report.uncovered, ["dir/a.cfg", "dir/b.cfg"]);
});

test("skips symlinks, which hold no content", () => {
  const { deps, exemptions, astGrepCalls } = harness({
    symlinks: ["skills/link.ts", "skills/link"],
  });
  const { report } = lintComments({
    files: ["skills/link.ts", "skills/link"],
    deps,
    exemptions,
  });
  assert.deepEqual(report.uncovered, []);
  assert.deepEqual(astGrepCalls.flat(), []);
});

test("covers an extensionless script by its shell shebang", () => {
  const { deps, exemptions, astGrepCalls } = harness({
    heads: { "hooks/run": "#!/usr/bin/env bash\n", "hooks/conf": "A 1\n" },
  });
  const { report } = lintComments({
    files: ["hooks/run", "hooks/conf"],
    deps,
    exemptions,
  });
  assert.deepEqual(report.uncovered, ["hooks/conf"]);
  assert.deepEqual(astGrepCalls.flat(), ["hooks/run"]);
});

test("sends YAML under templates to the line-start rule, not ast-grep", () => {
  const { deps, exemptions, astGrepCalls } = harness({
    lineStart: (path) =>
      path.includes("/templates/")
        ? { language: "Helm", lines: [3] }
        : undefined,
  });
  const { report } = lintComments({
    files: ["charts/x/templates/a.yaml", "charts/x/values.yaml"],
    deps,
    exemptions,
  });
  assert.deepEqual(astGrepCalls.flat(), ["charts/x/values.yaml"]);
  assert.deepEqual(report.languages.Helm.files, {
    "charts/x/templates/a.yaml": [3],
  });
});

test("without files, scans every tracked file", () => {
  const { deps, exemptions, astGrepCalls } = harness();
  lintComments({ tracked: () => ["a.ts", "b.ts"], deps, exemptions });
  assert.deepEqual(astGrepCalls.flat(), ["a.ts", "b.ts"]);
});

test("a match exits 1 in enforce, and the single switch decides the mode", () => {
  const { deps, exemptions } = harness({
    astGrepOutput: match("a.ts", 0, "TypeScript"),
  });
  const { report, exitCode } = lintComments({
    files: ["a.ts"],
    deps,
    exemptions,
  });
  assert.equal(enforce, true);
  assert.equal(report.mode, "enforce");
  assert.equal(exitCode, 1);
  const audited = lintComments({
    files: ["a.ts"],
    deps,
    exemptions,
    enforce: false,
  });
  assert.equal(audited.report.mode, "audit");
  assert.equal(audited.report.total, 1);
  assert.equal(audited.exitCode, 0);
});

test("enforce exits 0 when nothing matches", () => {
  const { deps, exemptions } = harness();
  const { exitCode } = lintComments({ files: ["a.ts"], deps, exemptions });
  assert.equal(exitCode, 0);
});

test("covers a systemd timer by its line-start comments", () => {
  assert.deepEqual(
    scanLineStartComments("a/b.timer", "[Timer]\n; one\n# two\n"),
    { language: "Systemd", lines: [2, 3] },
  );
});
