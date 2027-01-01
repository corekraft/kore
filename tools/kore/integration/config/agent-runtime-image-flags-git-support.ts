import { execFileSync, spawnSync } from "node:child_process";
import { parse } from "yaml";
import {
  approvedImagesPath,
  imageFlagsPath,
  isRecord,
} from "./agent-runtime-image-flags-support.js";

const flagsAtCommitPath = "apps/agent-runtime/flags.yaml";

function gitIn(root: string, args: string[]): string {
  return execFileSync(
    "git",
    [
      "-c",
      "user.name=spec",
      "-c",
      "user.email=spec@example.invalid",
      "-c",
      "commit.gpgSign=false",
      ...args,
    ],
    { cwd: root, encoding: "utf8", env: cleanGitEnv() },
  ).trim();
}

function cleanGitEnv(): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, value] of Object.entries(process.env)) {
    if (value !== undefined && !name.startsWith("GIT_")) {
      env[name] = value;
    }
  }
  return env;
}

function hasCommit(root: string, commit: string): boolean {
  try {
    execFileSync("git", ["cat-file", "-e", commit], {
      cwd: root,
      stdio: "ignore",
      env: cleanGitEnv(),
    });
    return true;
  } catch {
    return false;
  }
}

function isShallowRepository(root: string): boolean {
  return gitIn(root, ["rev-parse", "--is-shallow-repository"]) === "true";
}

function fetchCommitHistory(root: string, commit: string): void {
  const shallow = isShallowRepository(root);
  if (!shallow && hasCommit(root, commit)) {
    return;
  }
  const fetchArgs = [
    "fetch",
    ...(shallow ? ["--unshallow"] : []),
    "--no-tags",
    "--filter=blob:none",
    "origin",
    commit,
  ];
  const fetched = spawnSync("git", fetchArgs, {
    cwd: root,
    env: cleanGitEnv(),
  });
  if (fetched.status !== 0 || !hasCommit(root, commit)) {
    throw new Error(
      `Fetching the history of commit ${commit} from origin did not complete: ${String(fetched.stderr).trim()}. Run \`git ${fetchArgs.join(" ")}\` in ${root}, then rerun this spec.`,
    );
  }
}

export function flagsAtCommit(root: string, commit: string): string[] {
  fetchCommitHistory(root, commit);
  const shown = spawnSync("git", ["show", `${commit}:${flagsAtCommitPath}`], {
    cwd: root,
    encoding: "utf8",
    env: cleanGitEnv(),
  });
  if (shown.status !== 0) {
    throw new Error(
      `Reading ${flagsAtCommitPath} at commit ${commit} from git failed: ${String(shown.stderr).trim()}. To fix: check that commit ${commit} is on origin and holds ${flagsAtCommitPath}, then rerun this spec.`,
    );
  }
  let parsed: unknown;
  try {
    parsed = parse(shown.stdout);
  } catch (error) {
    throw new Error(
      `${flagsAtCommitPath} at commit ${commit} is not valid YAML: ${error instanceof Error ? error.message : String(error)}. To fix: correct ${flagsAtCommitPath} at commit ${commit}, or change the commit in ${imageFlagsPath}, then rerun this spec.`,
    );
  }
  if (!isRecord(parsed) || !Array.isArray(parsed["flags"])) {
    throw new Error(
      `${flagsAtCommitPath} at commit ${commit} must hold a flags array. To fix: correct ${flagsAtCommitPath} at commit ${commit}, or change the commit in ${imageFlagsPath}, then rerun this spec.`,
    );
  }
  const names: string[] = [];
  for (const flag of parsed["flags"]) {
    if (!isRecord(flag) || typeof flag["name"] !== "string") {
      throw new Error(
        `${flagsAtCommitPath} at commit ${commit} must hold flags that each have a name. To fix: correct ${flagsAtCommitPath} at commit ${commit}, or change the commit in ${imageFlagsPath}, then rerun this spec.`,
      );
    }
    names.push(flag["name"]);
  }
  return names;
}

export function approvedPublishShort(image: string, digest: string): string {
  const match = /:0\.1\.0_([0-9a-f]+)@sha256:/.exec(image);
  if (match?.[1] === undefined) {
    throw new Error(
      `${approvedImagesPath} gives the image ${image} for digest ${digest}, which has no :0.1.0_<short>@sha256: tag. To fix: give that approved image its publish tag, or correct the image in ${approvedImagesPath}, then rerun this spec.`,
    );
  }
  return match[1];
}

export function commitForShort(
  root: string,
  short: string,
  digest: string,
): string {
  const resolved = spawnSync("git", ["rev-parse", `${short}^{commit}`], {
    cwd: root,
    encoding: "utf8",
    env: cleanGitEnv(),
  });
  if (resolved.status !== 0) {
    throw new Error(
      `Resolving the publish commit ${short} of the approved image ${digest} failed: ${String(resolved.stderr).trim()}. To fix: check that commit ${short} is on origin, then rerun this spec.`,
    );
  }
  return resolved.stdout.trim();
}
