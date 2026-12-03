import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { basename } from "node:path";
import { expand, isDash, MAIN } from "./guard-role-merge.js";
import { commandOf } from "./guard-shell.js";

export interface Branches {
  current: string | undefined;
  tracked: string | undefined;
}

const cleanEnv = (): NodeJS.ProcessEnv =>
  Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("GIT_")),
  );

const git = (root: string, args: string[]): string | undefined => {
  try {
    return execFileSync("git", ["-C", root, ...args], {
      env: cleanEnv(),
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 15000,
    }).trim();
  } catch {
    return undefined;
  }
};

const branchName = (ref: string): string =>
  ref.startsWith("refs/heads/") ? ref.slice("refs/heads/".length) : ref;

export function branchesOf(root: string): Branches {
  const current = git(root, ["symbolic-ref", "--short", "-q", "HEAD"]);
  const merge =
    current === undefined || current === ""
      ? undefined
      : git(root, ["config", "--get", `branch.${current}.merge`]);
  return {
    current: current === "" ? undefined : current,
    tracked:
      merge === undefined || merge === "" ? undefined : branchName(merge),
  };
}

const GIT_VALUED = new Set(["-C", "--git-dir", "--work-tree", "--namespace"]);
const GIT_CONFIG = new Set(["-c", "--config-env"]);

export interface GitCall {
  config: string[];
  sub: string | undefined;
  args: string[];
}

export function gitCall(line: readonly string[]): GitCall | undefined {
  const { name, args } = commandOf(line);
  if (name !== "git") {
    return undefined;
  }
  const config: string[] = [];
  let at = 0;
  while (isDash(args[at])) {
    const word = args[at] as string;
    const [flag = "", inline] = word.split(/=(.*)/s);
    const value = GIT_CONFIG.has(flag) ? (inline ?? args[at + 1] ?? "") : "";
    if (GIT_CONFIG.has(flag)) {
      config.push(value.split("=")[0] ?? "");
    }
    at +=
      inline === undefined && (GIT_VALUED.has(word) || GIT_CONFIG.has(word))
        ? 2
        : 1;
  }
  return { config, sub: args[at], args: args.slice(at + 1) };
}

export const PUSH_KEY = /^(remote|push|branch)\./i;

function pushArgs(line: readonly string[]): string[] | undefined {
  const call = gitCall(line);
  return call?.sub === "push" ? call.args : undefined;
}

function pushConfigured(line: readonly string[]): boolean {
  const call = gitCall(line);
  return call?.sub === "push" && call.config.some((key) => PUSH_KEY.test(key));
}

const sendsToMain = (target: string | undefined): boolean =>
  target === MAIN || (target?.includes("*") ?? false);

function refspecsOf(words: readonly string[]): string[] {
  const at = words.indexOf("--repo");
  const named = at >= 0 || words.some((w) => w.startsWith("--repo="));
  const positional = words.filter(
    (w, i) => !w.startsWith("-") && !(at >= 0 && i === at + 1),
  );
  return named ? positional : positional.slice(1);
}

function namesMain(line: readonly string[]): boolean {
  const words = pushArgs(line);
  if (words === undefined) {
    return false;
  }
  return (
    words.some((w) => w === "--all" || w === "--mirror") ||
    refspecsOf(words).some((spec) =>
      sendsToMain(
        branchName(
          (spec.startsWith("+") ? spec.slice(1) : spec).split(":").at(-1) ?? "",
        ),
      ),
    )
  );
}

function tracksMain(line: readonly string[], root: string): boolean {
  const words = pushArgs(line);
  if (words === undefined) {
    return false;
  }
  const refspecs = refspecsOf(words);
  const headOnly = refspecs.every((spec) => spec === "HEAD");
  if (!headOnly) {
    return false;
  }
  if (!existsSync(root)) {
    return false;
  }
  const { current, tracked } = branchesOf(root);
  return current === undefined || sendsToMain(current) || sendsToMain(tracked);
}

export const pushesToMain = (segment: readonly string[]): boolean => {
  const lines = expand(segment);
  const viaXargs = lines.some(
    (line, at) =>
      basename(line[0] ?? "") === "xargs" &&
      lines.slice(at + 1).some((inner) => pushArgs(inner) !== undefined),
  );
  return (
    viaXargs || lines.some((line) => namesMain(line) || pushConfigured(line))
  );
};

export const pushesByTracking = (
  segment: readonly string[],
  root: string,
): boolean => expand(segment).some((line) => tracksMain(line, root));
