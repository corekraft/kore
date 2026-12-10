import type { CommandContext, FileSystem } from "../runtime/index.js";
import type { Pattern } from "./declaration.js";
import type { ChangedFile } from "./diff.js";
import { selectDiff } from "./diff-select.js";
import {
  classifyLightPath,
  LIGHT_PATH_FLAG,
  type FlagValueEdit,
  type LightPathVerdict,
} from "./light-path.js";
import { localFlagOn, LOOP_SELF_CHANGE_FLAG } from "./self-change-flag.js";

const FLAG_FILES = ["infra/environments/**", "infra/catalog/**"];
const CATALOG = "infra/catalog/";
const SECTION = /^(?=diff --git )/m;
const HEADER = /^diff --git a\/(\S+) b\//;
const OVERLAY_FLAG = /^"?([a-z][a-z0-9-]*)"?\s*:\s*(true|false)\b/;
const CATALOG_NAME = /"name"\s*:\s*"([a-z][a-z0-9-]*)"/;

function changeOf(line: string): FlagValueEdit["change"] | undefined {
  if (line.startsWith("+++ ") || line.startsWith("--- ")) {
    return undefined;
  }
  if (line.startsWith("+")) {
    return "added";
  }
  return line.startsWith("-") ? "removed" : undefined;
}

function changedLines(section: string, file: string): FlagValueEdit[] {
  return section.split("\n").flatMap((line) => {
    const change = changeOf(line);
    return change === undefined ? [] : edit(file, change, line.slice(1));
  });
}

function edit(
  file: string,
  change: FlagValueEdit["change"],
  body: string,
): FlagValueEdit[] {
  if (file.startsWith(CATALOG)) {
    const name = CATALOG_NAME.exec(body)?.[1];
    return name === undefined
      ? []
      : [{ file, flag: name, change, value: true }];
  }
  const match = OVERLAY_FLAG.exec(body.trimStart());
  return match === null || match[1] === undefined || match[2] === undefined
    ? []
    : [{ file, flag: match[1], change, value: match[2] === "true" }];
}

export function flagEdits(text: string): FlagValueEdit[] {
  return text
    .split(SECTION)
    .filter((section) => section.startsWith("diff --git "))
    .flatMap((section) => {
      const file = HEADER.exec(section)?.[1] ?? "";
      return changedLines(section, file);
    });
}

export interface LightRead {
  fs: FileSystem;
  root: string;
  pattern: Pattern | undefined;
  files: readonly ChangedFile[];
  rawDiff: string;
  idea: string | undefined;
}

function pathsOf(files: readonly ChangedFile[]): string[] {
  return files.flatMap((file) =>
    file.previousPath === "" || file.previousPath === file.path
      ? [file.path]
      : [file.path, file.previousPath],
  );
}

export async function lightVerdict(read: LightRead): Promise<LightPathVerdict> {
  const { fs, root } = read;
  const flagOn = await localFlagOn(fs, root, LIGHT_PATH_FLAG);
  const loopOn = await localFlagOn(fs, root, LOOP_SELF_CHANGE_FLAG);
  return classifyLightPath({
    flagOn,
    pattern: read.pattern,
    changedPaths: pathsOf(read.files),
    flagValueEdits: flagEdits(selectDiff(read.rawDiff, FLAG_FILES)),
    loopChallengeRequested: loopOn && read.idea !== undefined,
  });
}

export interface LightFields {
  light?: boolean;
  lightReasons?: string[];
}

export async function lightFields(
  context: CommandContext,
  root: string,
  declaration: { pattern: Pattern; idea: string | undefined },
  files: readonly ChangedFile[],
  rawDiff: string,
): Promise<LightFields> {
  const verdict = await lightVerdict({
    fs: context.deps.fs,
    root,
    pattern: declaration.pattern,
    files,
    rawDiff,
    idea: declaration.idea,
  });
  return verdict.light
    ? { light: true }
    : { light: false, lightReasons: verdict.reasons };
}
