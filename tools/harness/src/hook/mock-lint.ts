import { environments, readOverlay } from "../flag/index.js";
import {
  CommandError,
  type FileSystem,
  type RunOptions,
  type Runner,
} from "../runtime/index.js";

export const MOCK_LINT_FLAG = "unit-spec-mock-lint";

const ENVIRONMENT = "local";
const PACKAGE_FILE = /^tools\/(?:harness|kore)\/.*\.ts$/;
const SPEC = /\.spec\.ts$/;
const RULE_CODE = "kore(unit-spec-mock)";

export class MockLintError extends CommandError {}

export interface MockFinding {
  file: string;
  line: number;
  key: string;
  detail: string;
}

export interface MockLintDeps {
  runner: Runner;
  fs: FileSystem;
}

interface Spec {
  path: string;
  old: string;
}

interface Diagnostic {
  code?: string;
  message: string;
  filename: string;
  labels?: { span: { line: number } }[];
}

type Run = (
  command: string,
  args: readonly string[],
  options?: RunOptions,
) => Promise<string>;

export async function mockLintOn(
  fs: FileSystem,
  root: string,
): Promise<boolean> {
  if (!(await environments(fs, root)).includes(ENVIRONMENT)) {
    return false;
  }
  const overlay = await readOverlay(fs, root, ENVIRONMENT);
  return overlay.features[MOCK_LINT_FLAG] === true;
}

const commitCheck = (sha: string | undefined) =>
  `Check that commit ${sha} exists with \`git cat-file -e ${sha}\``;

function fixFor(command: string, args: readonly string[]): string {
  if (command !== "git") {
    return "Check that the temporary directory is writable";
  }
  switch (args[0]) {
    case "merge-base":
      return `Fetch both commits with \`git fetch origin ${args[1]?.replace(/^origin\//, "")} ${args[2]}\` and check that they share history`;
    case "fetch":
      return `Check that origin has commit ${args.at(-1)} and that GitHub is reachable`;
    case "archive":
      return commitCheck(args[3]);
    case "ls-tree":
      return commitCheck(args[2]);
    default:
      return commitCheck(args.at(-1));
  }
}

const runIn =
  (runner: Runner, root: string): Run =>
  async (command, args, options) => {
    const result = await runner.run(command, args, { cwd: root, ...options });
    if (result.code !== 0) {
      const name = command === "git" ? `git ${args[0]}` : command;
      const stderr = result.stderr.trim();
      const what =
        stderr === ""
          ? `exited ${result.code} with no output`
          : `failed: ${stderr}`;
      throw new MockLintError(
        `\`${name}\` ${what}. ${fixFor(command, args)}, then rerun`,
      );
    }
    return result.stdout;
  };

const inTree = async (run: Run, sha: string, paths: string[]) =>
  paths.length === 0
    ? new Set<string>()
    : new Set(
        (await run("git", ["ls-tree", "--name-only", sha, "--", ...paths]))
          .split("\n")
          .filter((line) => line !== ""),
      );

async function touchedSpecs(
  run: Run,
  base: string,
  head: string,
): Promise<Spec[]> {
  const rows = (await run("git", ["diff", "--name-status", "-M", base, head]))
    .split("\n")
    .map((row) => row.split("\t"))
    .filter(([status]) => status !== "" && status !== "D")
    .map(([, first = "", second]) => ({ old: first, path: second ?? first }))
    .filter(({ path }) => PACKAGE_FILE.test(path));
  const changed = rows.filter(({ path }) => SPEC.test(path));
  const siblings = rows
    .filter(({ path }) => !SPEC.test(path))
    .map(({ path }) => path.replace(/\.ts$/, ".spec.ts"))
    .filter((path) => !changed.some((spec) => spec.path === path));
  const present = await inTree(run, head, siblings);
  return [
    ...changed,
    ...siblings
      .filter((path) => present.has(path))
      .map((path) => ({ path, old: path })),
  ];
}

function parsed(stdout: string, stderr: string): Diagnostic[] {
  try {
    const { diagnostics } = JSON.parse(stdout) as {
      diagnostics: Diagnostic[];
    };
    const other = diagnostics.find((d) => d.code !== RULE_CODE);
    if (other) {
      throw new MockLintError(
        `oxlint could not lint ${other.filename}: ${other.message}. Fix that file so it parses, then rerun`,
      );
    }
    return diagnostics;
  } catch (error) {
    if (!(error instanceof SyntaxError)) {
      throw error;
    }
    const output = `${stdout}${stderr}`.trim();
    throw new MockLintError(
      `oxlint failed: ${output}. Run \`npm ci --prefix tools/harness\`, then rerun`,
    );
  }
}

interface Side {
  deps: MockLintDeps;
  root: string;
  dir: string;
  name: "head" | "base";
  sha: string;
  paths: string[];
}

async function lintSide(side: Side): Promise<MockFinding[]> {
  const { deps, root, dir, name, sha, paths } = side;
  if (paths.length === 0) {
    return [];
  }
  const run = runIn(deps.runner, root);
  const tree = `${dir}/${name}`;
  const tar = `${tree}.tar`;
  await run("git", [
    "archive",
    "--format=tar",
    `--output=${tar}`,
    sha,
    "--",
    "tools",
  ]);
  await run("mkdir", [tree]);
  await run("tar", ["-xf", tar, "-C", tree]);
  const result = await deps.runner.run(
    `${root}/tools/harness/node_modules/.bin/oxlint`,
    ["-c", `${dir}/oxlint.json`, "-f", "json", ...paths],
    { cwd: tree },
  );
  return parsed(result.stdout, result.stderr).map((d) => {
    const split = d.message.indexOf(": ");
    return {
      file: d.filename,
      line: d.labels?.[0]?.span.line ?? 1,
      key: d.message.slice(0, split),
      detail: d.message.slice(split + 2),
    };
  });
}

const config = (root: string): string =>
  JSON.stringify({
    plugins: [],
    categories: { correctness: "off" },
    jsPlugins: [`${root}/tools/harness/lint/unit-spec-mock/plugin.mjs`],
    rules: { "kore/unit-spec-mock": "warn" },
  });

async function ratchet(
  deps: MockLintDeps,
  root: string,
  dir: string,
  commits: { base: string; head: string; specs: Spec[] },
): Promise<MockFinding[]> {
  const { base, head, specs } = commits;
  await deps.fs.writeFile(`${dir}/oxlint.json`, config(root));
  const found = await lintSide({
    deps,
    root,
    dir,
    name: "head",
    sha: head,
    paths: specs.map((s) => s.path),
  });
  const olds = specs.map((s) => s.old);
  const existed = await inTree(runIn(deps.runner, root), base, olds);
  const before = await lintSide({
    deps,
    root,
    dir,
    name: "base",
    sha: base,
    paths: olds.filter((path) => existed.has(path)),
  });
  const had = new Set(before.map((f) => `${f.file}\n${f.key}`));
  return found.filter((f) => {
    const old = specs.find((s) => s.path === f.file)?.old ?? f.file;
    return !had.has(`${old}\n${f.key}`);
  });
}

export async function mockFindings(
  deps: MockLintDeps,
  root: string,
  range: { base: string; head: string },
): Promise<MockFinding[]> {
  const run = runIn(deps.runner, root);
  const commit = `${range.head}^{commit}`;
  const known = await deps.runner.run("git", ["cat-file", "-e", commit], {
    cwd: root,
  });
  if (known.code !== 0) {
    await run("git", ["fetch", "--quiet", "origin", range.head]);
  }
  const base = (
    await run("git", ["merge-base", range.base, range.head])
  ).trim();
  const specs = await touchedSpecs(run, base, range.head);
  if (specs.length === 0) {
    return [];
  }
  const dir = (await run("mktemp", ["-d"])).trim();
  try {
    return await ratchet(deps, root, dir, { base, head: range.head, specs });
  } finally {
    await run("rm", ["-rf", dir]);
  }
}
