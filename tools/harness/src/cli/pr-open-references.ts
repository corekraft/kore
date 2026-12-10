import { JudgeError } from "../judge/index.js";
import type { Mode } from "../guardrail/index.js";
import type { Runner } from "../runtime/index.js";
import { featureNamesOf, flagNamesOf } from "./pr-open-flag-names.js";
import { linkPathsOf } from "./pr-open-links.js";

type Git = Pick<Runner, "run">;

const OVERLAYS = "infra/environments";
const OVERLAY_FILE = /\/environment\.yaml$/;
const MISSING_PATH = /does not exist in 'HEAD'/;
const UNCOMMITTED_PATH = /exists on disk, but not in 'HEAD'/;
const ROOT = ".";
const NAME_CHARACTER = /[a-z0-9-]/;

export async function referencesGate(
  runner: Git,
  root: string,
  body: string,
  flagMode: Mode,
): Promise<string[]> {
  const links = await missingLinks(runner, root, linkPathsOf(body));
  const flags = await flagFindings(runner, root, flagNamesOf(body), flagMode);
  const enforced = flagMode === "enforce";
  const refusals = enforced ? [...links, ...flags] : links;
  if (refusals.length > 0) {
    throw new JudgeError(
      `the PR body names files or flags that HEAD does not have:\n- ${refusals.join("\n- ")}\nFix each name, then rerun \`harness pr open\`.`,
    );
  }
  return enforced ? [] : flags;
}

async function flagFindings(
  runner: Git,
  root: string,
  names: readonly string[],
  mode: Mode,
): Promise<string[]> {
  try {
    return await undeclaredFlags(runner, root, names);
  } catch (error) {
    if (mode === "enforce" || !(error instanceof JudgeError)) {
      throw error;
    }
    return [error.message];
  }
}

async function missingLinks(
  runner: Git,
  root: string,
  paths: readonly string[],
): Promise<string[]> {
  const refusals: string[] = [];
  for (const path of paths) {
    if (path === ROOT) {
      continue;
    }
    if (path === ".." || path.startsWith("../")) {
      refusals.push(
        `${path}: points outside the repository. Write the link from the repository root, such as \`docs/index.md\`. For a page that is not a file, such as a pull request, use its full GitHub URL.`,
      );
      continue;
    }
    const done = await runner.run("git", ["cat-file", "-e", `HEAD:${path}`], {
      cwd: root,
    });
    if (done.code === 0) {
      continue;
    }
    if (UNCOMMITTED_PATH.test(done.stderr)) {
      refusals.push(
        `${path}: exists in the working tree but is not committed to HEAD. Commit the file, or remove the link.`,
      );
    } else if (MISSING_PATH.test(done.stderr)) {
      refusals.push(
        `${path}: no such file at HEAD. Fix the link to a file that exists, or remove it.`,
      );
    } else {
      throw new JudgeError(
        `git could not check ${path} at HEAD: ${done.stderr.trim()}. Fix that git error, then rerun \`harness pr open\`.`,
      );
    }
  }
  return refusals;
}

async function undeclaredFlags(
  runner: Git,
  root: string,
  names: readonly string[],
): Promise<string[]> {
  if (names.length === 0) {
    return [];
  }
  const declared = await declaredAtHead(runner, root);
  const undeclared = names.filter((name) => !declared.includes(name));
  if (undeclared.length === 0) {
    return [];
  }
  const added = await addedLinesOf(runner, root);
  return undeclared
    .filter((name) => !added.some((line) => namedIn(line, name)))
    .map(
      (name) =>
        `\`${name}\`: no environment overlay at HEAD declares it, and the diff does not add it. Declare it in an environment overlay, or write the name without backticks if it is not a flag.`,
    );
}

async function declaredAtHead(runner: Git, root: string): Promise<string[]> {
  const listed = await runner.run(
    "git",
    ["ls-tree", "-r", "--name-only", "HEAD", "--", OVERLAYS],
    { cwd: root },
  );
  if (listed.code !== 0) {
    throw new JudgeError(
      `git could not list the environment overlays at HEAD: ${listed.stderr.trim()}. Fix that git error, then rerun \`harness pr open\`.`,
    );
  }
  const names: string[] = [];
  for (const path of listed.stdout.split("\n").filter(isOverlay)) {
    const shown = await runner.run("git", ["show", `HEAD:${path}`], {
      cwd: root,
    });
    if (shown.code !== 0) {
      throw new JudgeError(
        `git could not read ${path} at HEAD: ${shown.stderr.trim()}. Fix that git error, then rerun \`harness pr open\`.`,
      );
    }
    names.push(...featureNamesOf(path, shown.stdout));
  }
  return names;
}

function isOverlay(path: string): boolean {
  return path.startsWith(`${OVERLAYS}/`) && OVERLAY_FILE.test(path);
}

async function addedLinesOf(runner: Git, root: string): Promise<string[]> {
  const diff = await runner.run(
    "git",
    ["diff", "--no-color", "--no-ext-diff", "-M", "origin/main...HEAD"],
    { cwd: root },
  );
  if (diff.code !== 0) {
    throw new JudgeError(
      `git could not write the diff from origin/main to HEAD: ${diff.stderr.trim()}. Fetch origin/main, then rerun \`harness pr open\`.`,
    );
  }
  return diff.stdout
    .split("\n")
    .filter((line) => line.startsWith("+") && !line.startsWith("+++"));
}

function namedIn(line: string, name: string): boolean {
  for (
    let at = line.indexOf(name);
    at !== -1;
    at = line.indexOf(name, at + 1)
  ) {
    const before = line[at - 1] ?? "";
    const after = line[at + name.length] ?? "";
    if (!NAME_CHARACTER.test(before) && !NAME_CHARACTER.test(after)) {
      return true;
    }
  }
  return false;
}
