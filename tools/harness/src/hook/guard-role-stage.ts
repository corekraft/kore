import { isAbsolute, join, relative } from "node:path";
import * as links from "./guard-role-links.js";
import { splitSegments } from "./guard-shell.js";

const HOOK_TEST = /^\.claude\/hooks\/[A-Za-z0-9_][A-Za-z0-9_.-]*\.test\.mjs$/;
export const UNRESOLVED = /\.\.|[*$?[{}]/;

export function isHookTest(
  root: string,
  word: string,
  exists = false,
): boolean {
  if (isAbsolute(word) && UNRESOLVED.test(word)) {
    return false;
  }
  const inside = isAbsolute(word) ? relative(root, word) : word;
  const onDisk = join(root, inside);
  return (
    HOOK_TEST.test(inside) &&
    (exists ? links.isRegularFile(onDisk) : !links.isLinkOrFolder(onDisk))
  );
}

export function stagesHookTest(root: string, command: string): boolean {
  const segments = splitSegments(command);
  const [git = "", verb = "", ...args] = segments[0] ?? [];
  if (
    segments.length !== 1 ||
    git !== "git" ||
    !["add", "commit"].includes(verb) ||
    /[$`]|[<>]\(/.test(command)
  ) {
    return false;
  }
  const paths: string[] = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i] ?? "";
    if (verb === "commit" && (arg === "-m" || arg === "--message")) {
      i++;
    } else if (
      !(verb === "commit" && arg.startsWith("--message=")) &&
      arg !== "--"
    ) {
      paths.push(arg);
    }
  }
  return paths.length === 1 && isHookTest(root, paths[0] ?? "", true);
}
