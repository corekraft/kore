import type { Pattern } from "./declaration.js";
import { parseDiff, type ChangedFile } from "./diff.js";
import {
  classifyLightPath,
  LIGHT_PATH_FLAG,
  type FlagValueEdit,
} from "./light-path.js";

const FLAG_FILE =
  /^(infra\/environments\/.+\.ya?ml|infra\/catalog\/flags\.yaml)$/;
const FLAG_VALUE = /^\s*"?([A-Za-z0-9-]+)"?\s*:\s*(true|false)\s*,?\s*$/;
const FLAG_NAME = /"name"\s*:\s*"([A-Za-z0-9-]+)"/;

export function lightSkipReason(
  diff: string,
  flagOn: boolean,
  pattern: Pattern,
): string | undefined {
  if (!flagOn) {
    return undefined;
  }
  const files = parseDiff(diff);
  const verdict = classifyLightPath({
    flagOn,
    pattern,
    changedPaths: files.flatMap((file) => [file.path, file.previousPath]),
    flagValueEdits: files.flatMap(flagEditsOf),
    loopChallengeRequested: false,
  });
  return verdict.light
    ? `The \`${LIGHT_PATH_FLAG}\` flag is on, the safety pattern is \`${pattern}\`, and no protected path or flag value changed, so this change takes the light path. The judge reviews it there.`
    : undefined;
}

function flagEditsOf(file: ChangedFile): FlagValueEdit[] {
  if (!FLAG_FILE.test(file.path)) {
    return [];
  }
  const added = new Map<string, boolean>();
  const removed = new Map<string, boolean | undefined>();
  for (const { kind, text } of file.trail) {
    const value = FLAG_VALUE.exec(text);
    const name = FLAG_NAME.exec(text);
    if (kind === "added" && value !== null) {
      added.set(value[1] ?? "", value[2] === "true");
    }
    if (kind === "removed" && value !== null) {
      removed.set(value[1] ?? "", value[2] === "true");
    }
    if (kind === "removed" && value === null && name !== null) {
      removed.set(name[1] ?? "", undefined);
    }
  }
  const addedEdits = [...added].map(([flag, value]): FlagValueEdit => ({
    file: file.path,
    flag,
    change: removed.has(flag) ? "changed" : "added",
    value,
  }));
  const removedEdits = [...removed]
    .filter(([flag]) => !added.has(flag))
    .map(([flag, value]): FlagValueEdit => ({
      file: file.path,
      flag,
      change: "removed",
      ...(value === undefined ? {} : { value }),
    }));
  return [...addedEdits, ...removedEdits];
}
