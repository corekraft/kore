import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const RESULTS = "--results=verified,unknown,unverified";

export const RULE_FILE = "tools/image-secret-scan/rules.yaml";

export function publishArgs(rules: string): string[] {
  return [
    "stdin",
    RESULTS,
    "--no-update",
    "--no-verification",
    "--no-ignore-tag",
    "--fail",
    "--no-color",
    "--json",
    `--config=${rules}`,
  ];
}

function git(cwd: string, args: string[]): string {
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith("GIT_")),
  );
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=scan",
      "-c",
      "user.email=scan@example.com",
      "-c",
      "commit.gpgsign=false",
      ...args,
    ],
    { cwd, encoding: "utf8", env },
  ).trim();
}

export async function repository(file: string, text: string): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "scanner-options-repo-"));
  git(dir, ["init", "-q", "-b", "main"]);
  await writeFile(join(dir, file), text);
  await writeFile(join(dir, "exclude.txt"), "^\\.kore/\n");
  git(dir, ["add", file]);
  git(dir, ["commit", "-q", "-m", `add ${file}`]);
  return dir;
}

export function historyArgs(dir: string, rules: string): string[] {
  const sha = git(dir, ["rev-parse", "HEAD"]);
  return [
    "git",
    `file://${dir}`,
    "--branch",
    sha,
    "--no-update",
    "--no-verification",
    `--config=${rules}`,
    `--exclude-paths=${join(dir, "exclude.txt")}`,
    RESULTS,
    "--fail",
    "--no-color",
    "--json",
  ];
}

export async function treeArgs(text: string, rules: string): Promise<string[]> {
  const base = await mkdtemp(join(tmpdir(), "scanner-options-tree-"));
  const tree = join(base, "tree");
  await mkdir(tree);
  await writeFile(join(tree, "notes.txt"), text);
  const exclude = join(base, "exclude.txt");
  await writeFile(exclude, "^\\.kore/\n");
  return [
    "filesystem",
    tree,
    RESULTS,
    `--exclude-paths=${exclude}`,
    "--no-update",
    "--no-verification",
    `--config=${rules}`,
    "--fail",
    "--no-color",
  ];
}

const IGNORED_OPTIONS = ["--json", "--branch", "--since-commit"];

export function optionsOf(tokens: string[]): string[] {
  const options = tokens
    .map((token) => token.replace(/^["']|["']$/g, ""))
    .filter((token) => token.startsWith("--") && token !== "--")
    .filter((token) => !IGNORED_OPTIONS.includes(token.split("=")[0] ?? ""))
    .map((token) =>
      token.startsWith("--exclude-paths=")
        ? "--exclude-paths"
        : token.startsWith("--config=")
          ? "--config"
          : token,
    );
  return [...new Set(options)].sort();
}

export function commandOf(line: string): string[] {
  return (line.match(/"([^"]*)"/)?.[1] ?? "").split(/\s+/);
}

export function assertSameOptions(
  label: string,
  copy: string[],
  source: string[],
): void {
  const missing = source.filter((option) => !copy.includes(option));
  const extra = copy.filter((option) => !source.includes(option));
  assert.ok(
    missing.length === 0 && extra.length === 0,
    `${label} differs from its source. Missing from the copy: ${missing.join(" ") || "none"}. Extra in the copy: ${extra.join(" ") || "none"}.`,
  );
}
