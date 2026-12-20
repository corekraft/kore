import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const source = {
  repository: "https://github.com/corekraft/undercurrent.git",
  commit: "c582156043165bbaeda48986d29faf18860fc16b",
  folder: "apps/undercurrent",
};

const workflowFiles = [
  ".github/pull_request_template.md",
  ".github/rulesets/main.json",
  ".github/workflows/app-check.yml",
  ".github/workflows/check.yml",
  ".github/workflows/full.yml",
  ".github/workflows/images.yml",
  ".github/workflows/package-seed.yml",
  ".github/workflows/package-visibility.yml",
];

const testFiles = [
  "tests/app-check-workflow.test.mjs",
  "tests/images-workflow.test.mjs",
  "tests/package-seed.test.mjs",
  "tests/package-visibility.test.mjs",
  "tests/repository-files.test.mjs",
  "tests/ruleset.test.mjs",
  "tests/workflows.test.mjs",
];

const tokenPrefix = ["gh", "p", "_"].join("");
const patPrefix = ["github", "_pat_"].join("");

const literalFiles = {
  "bff/src/test/kotlin/dev/kore/bff/cockpit/RedactionTest.kt": {
    removed: [
      `for (token in listOf("${tokenPrefix}0123456789abcdef", "${patPrefix}11AAAAAA0abc")) {`,
      `"""{"a":"${tokenPrefix}0123456789abcdef","b":[{"c":"/home/agent"}],"d/e~f":"~/x"}"""`,
    ],
    added: [
      `for (token in listOf("ghp_" + "0123456789abcdef", "github_pat_" + "11AAAAAA0abc")) {`,
      `"""{"a":"\${"ghp_" + "0123456789abcdef"}","b":[{"c":"/home/agent"}],"d/e~f":"~/x"}"""`,
    ],
  },
  "bff/src/test/kotlin/dev/kore/bff/cockpit/SnapshotRouteTest.kt": {
    removed: [
      `"token":"${tokenPrefix}example","path":"/home/agent/secret"}`,
      `text shouldNotContain "${tokenPrefix}example"`,
    ],
    added: [
      `"token":"\${"ghp_" + "example"}","path":"/home/agent/secret"}`,
      `text shouldNotContain ("ghp_" + "example")`,
    ],
  },
};

const reformattedFile =
  "bff/src/main/kotlin/dev/kore/bff/cockpit/SnapshotRoute.kt";

const kinds = [
  {
    name: "left-out-test",
    description:
      "a test that reads the old .github folder, left out of the copy",
    paths: testFiles,
  },
  {
    name: "left-out-workflow",
    description: "a file of the old .github folder, left out of the copy",
    paths: workflowFiles,
  },
  {
    name: "runtime-literal",
    description:
      "a fake token literal rebuilt at run time, in a file listed under literalFiles",
    files: literalFiles,
  },
  {
    name: "reformat-whitespace",
    description:
      "a line break or a space added or removed by spotless, after the comment strip, in one named file",
    file: reformattedFile,
  },
  {
    name: "stripped-comment",
    description:
      "a comment line removed by the strip tool; a removed line must be a comment or blank",
    pattern: /^\s*(\/\/|\/\*|\*|#|<!--|-->|\*\/|$)/,
  },
];

const commentLine = /^\s*(\/\/|\/\*|\*|#|<!--|-->|\*\/|$)/;

function git(args, options = {}) {
  return execFileSync("git", args, {
    encoding: "utf8",
    maxBuffer: 1 << 28,
    ...options,
  });
}

function pinnedFiles(repository) {
  try {
    git(["fetch", "--no-tags", "--quiet", source.repository, source.commit], {
      cwd: repository,
    });
  } catch {
    process.stdout.write(
      `Cannot fetch the pinned commit ${source.commit} from ${source.repository}. Check the network access of this machine, then run mise run check-undercurrent-bytes again.\n`,
    );
    process.exit(1);
  }
  return git(["ls-tree", "-r", "--name-only", source.commit], {
    cwd: repository,
  })
    .split("\n")
    .filter(Boolean);
}

function pinnedText(repository, path) {
  return git(["show", `${source.commit}:${path}`], { cwd: repository });
}

function diffLines(repository, pinnedPath, copyPath) {
  const dir = mkdtempSync(join(tmpdir(), "undercurrent-bytes-"));
  try {
    const pinned = join(dir, "pinned");
    writeFileSync(pinned, pinnedText(repository, pinnedPath));
    let output = "";
    try {
      output = execFileSync("diff", [pinned, copyPath], {
        encoding: "utf8",
        maxBuffer: 1 << 28,
      });
    } catch (error) {
      if (error.status !== 1)
        throw new Error(
          `diff could not compare ${copyPath} with the pinned ${pinnedPath}: ${error.message}. Check that the diff command is installed and that the file can be read, then run mise run check-undercurrent-bytes again.`,
        );
      output = error.stdout ?? "";
    }
    const removed = [];
    const added = [];
    for (const line of output.split("\n")) {
      if (line.startsWith("< ")) removed.push(line.slice(2));
      if (line.startsWith("> ")) added.push(line.slice(2));
    }
    return { removed, added };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function classify(path, removed, added) {
  const trimmed = (lines) => lines.map((line) => line.trim());
  const literal = literalFiles[path];
  if (literal) {
    const expectedRemoved = new Set(literal.removed.map((line) => line.trim()));
    const expectedAdded = new Set(literal.added.map((line) => line.trim()));
    const unknown = [
      ...trimmed(removed).filter(
        (line) => !commentLine.test(line) && !expectedRemoved.has(line),
      ),
      ...trimmed(added).filter((line) => !expectedAdded.has(line)),
    ];
    return unknown.length === 0
      ? { kind: "runtime-literal", count: removed.length + added.length }
      : { kind: null, unknown };
  }
  if (added.length === 0 && removed.every((line) => commentLine.test(line))) {
    return { kind: "stripped-comment", count: removed.length };
  }
  return {
    kind: null,
    unknown: [...removed.map((l) => `- ${l}`), ...added.map((l) => `+ ${l}`)],
  };
}

function main() {
  const repository = git(["rev-parse", "--show-toplevel"]).trim();
  const pinned = pinnedFiles(repository);
  const copy = git(["ls-files", "--", source.folder], {
    cwd: repository,
  })
    .split("\n")
    .filter(Boolean)
    .map((path) => path.slice(source.folder.length + 1));
  const copySet = new Set(copy);
  const pinnedSet = new Set(pinned);
  const failures = [];
  const counts = Object.fromEntries(kinds.map((kind) => [kind.name, 0]));

  for (const kind of kinds) {
    for (const path of kind.paths ?? []) {
      if (!pinnedSet.has(path))
        failures.push(
          `${path}: not in the pinned commit, so it cannot be left out. Remove the path from the approved list in tools/undercurrent-byte-check/check.mjs, or move the pinned commit to one that has it.`,
        );
    }
  }

  const leftOut = pinned.filter((path) => !copySet.has(path));
  const approvedLeftOut = new Set([
    ...testFiles.map((p) => p),
    ...workflowFiles,
  ]);
  for (const path of leftOut) {
    if (!approvedLeftOut.has(path))
      failures.push(
        `${path}: left out and not approved. Copy the file back into apps/undercurrent, or add it to the approved lists in tools/undercurrent-byte-check/check.mjs.`,
      );
    else
      counts[
        testFiles.includes(path) ? "left-out-test" : "left-out-workflow"
      ] += 1;
  }
  for (const path of copy) {
    if (!pinnedSet.has(path))
      failures.push(
        `${path}: added in the copy and not in the pinned commit. Remove the file from apps/undercurrent, or move the pinned commit to one that has it.`,
      );
  }

  for (const path of copy.filter((entry) => pinnedSet.has(entry))) {
    const { removed, added } = diffLines(
      repository,
      path,
      join(repository, source.folder, path),
    );
    if (removed.length === 0 && added.length === 0) continue;
    if (path === reformattedFile) {
      const comparable = (text) =>
        text
          .split("\n")
          .filter((line) => !commentLine.test(line))
          .map((line) => line.replace(/\s/g, ""))
          .filter((line) => line.length > 0);
      const pinnedCode = comparable(pinnedText(repository, path));
      const copyCode = comparable(
        readFileSync(join(repository, source.folder, path), "utf8"),
      );
      if (
        pinnedCode.length === copyCode.length &&
        pinnedCode.every((line, i) => line === copyCode[i])
      ) {
        counts["reformat-whitespace"] += removed.length + added.length;
        continue;
      }
      failures.push(
        `${path}: differs by more than line breaks and spaces, so it is not the reformat kind. Restore the pinned code in apps/undercurrent; only blank lines, spaces and comments may differ.`,
      );
      continue;
    }
    const result = classify(path, removed, added);
    if (result.kind === null) {
      failures.push(
        `${path}: differs by a line that is not an approved kind: ${result.unknown.join(" | ")}. Restore the pinned line in apps/undercurrent, or add the line to the approved kinds in tools/undercurrent-byte-check/check.mjs.`,
      );
    } else {
      counts[result.kind] += result.count;
    }
  }

  const summary = kinds
    .map((kind) => `${kind.name} ${counts[kind.name]}`)
    .join(", ");
  if (failures.length > 0) {
    process.stdout.write(
      `byte check failed against ${source.commit} (${summary}):\n${failures.join("\n")}\n`,
    );
    process.exit(1);
  }
  process.stdout.write(
    `byte check passed against ${source.commit}: every difference is an approved kind (${summary})\n`,
  );
}

main();
