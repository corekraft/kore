import { isCharterPath } from "./charter-paths.js";
import type { ChangedFile } from "./diff.js";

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
