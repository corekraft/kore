import { isCharterPath } from "./charter-paths.js";
import type { ChangedFile } from "./diff.js";
import { isFixTitle } from "./none-evidence.js";

export const TEST_FILE = /\.(spec|test)\.[cm]?[jt]sx?$/;
export const CODE = /\.[cm]?[jt]sx?$/;
const MARKDOWN = /\.md$/;
const PROMPT =
  /^(\.claude\/|skills\/|docs\/agents\/|docs\/principles\/)|(^|\/)(CLAUDE|AGENTS)\.md$/;

const exemptPath = (path: string): boolean =>
  TEST_FILE.test(path) || (MARKDOWN.test(path) && !PROMPT.test(path));

const exemptFile = (f: ChangedFile) =>
  [f.path, f.previousPath].every(exemptPath);

export const addsSource = (f: ChangedFile) =>
  !exemptFile(f) &&
  (f.status === "added" || f.status === "copied" || f.status === "renamed");

const readablePath = (path: string): boolean =>
  !PROMPT.test(path) && (CODE.test(path) || MARKDOWN.test(path));

export const unreadable = (f: ChangedFile) =>
  ![f.path, f.previousPath].every(readablePath);

export const touchesCharter = (f: ChangedFile) =>
  [f.path, f.previousPath].some(isCharterPath);

export const RERUN = "Check `gh auth status`, then rerun the precheck.";

const toolingOnly = (hints: Record<string, unknown>): boolean =>
  hints["toolingOnly"] === true;

export function titleFailures(hints: Record<string, unknown>): string[] {
  if (toolingOnly(hints)) {
    return [];
  }
  const title = hints["title"];
  if (typeof title !== "string") {
    return [`the pull request title could not be read. ${RERUN}`];
  }
  return isFixTitle(title)
    ? []
    : [`the title "${title}" is not a fix title (type fix, no !)`];
}

export function addedFailures(hints: Record<string, unknown>): string[] {
  if (toolingOnly(hints)) {
    return [];
  }
  const added = hints["addedSourceFiles"];
  if (!Array.isArray(added)) {
    return [`the files the diff adds could not be read. ${RERUN}`];
  }
  return added.length === 0
    ? []
    : [
        `the diff adds, copies or renames a file that is neither a test nor markdown outside the prompt paths: ${added.join(", ")}. Declare a safety pattern that fits it, or take the file out of the change`,
      ];
}

export function uncheckedFailures(hints: Record<string, unknown>): string[] {
  if (toolingOnly(hints)) {
    return [];
  }
  const unchecked = hints["uncheckedFiles"];
  if (!Array.isArray(unchecked)) {
    return [`the files the diff changes could not be read. ${RERUN}`];
  }
  return unchecked.length === 0
    ? []
    : [
        `the diff changes a file that the none rule cannot read: ${unchecked.join(", ")}. None reads only TypeScript, JavaScript and markdown outside the prompt paths (.claude/, skills/, docs/agents/, docs/principles/, CLAUDE.md, AGENTS.md). Declare a safety pattern that fits the file, or take it out of the change`,
      ];
}
