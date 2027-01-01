import type { ChangedFile } from "./diff.js";
import {
  defaultValueOf,
  isAppFlagsFile,
  isFalseValue,
  loneValueOf,
  valueText,
} from "./app-declared-source.js";

function defaultRefusal(path: string, line: number, value: string): string {
  const verb = value === "true" ? "turns" : "can turn";
  return `${path} sets a default to ${value} at line ${line}. A default of ${value} ${verb} its flag on, so set that default back to false there, then rerun the precheck`;
}

export function defaultRefusals(files: readonly ChangedFile[]): string[] {
  return files.filter(isAppFlagsFile).flatMap((file) => {
    const added = new Map(
      file.addedLines.map(({ line, text }) => [line, text]),
    );
    return file.addedLines.flatMap(({ line, text }) => {
      const value = defaultValueOf(text);
      if (value === "") {
        const next = added.get(line + 1);
        return next !== undefined && isFalseValue(valueText(next))
          ? []
          : [
              `${file.path} sets a default at line ${line}, and the value of that default is not shown false on the next line. Write the default on one line as "default": false, then rerun the precheck`,
            ];
      }
      if (value !== undefined) {
        return isFalseValue(value)
          ? []
          : [defaultRefusal(file.path, line, value)];
      }
      const lone = loneValueOf(text);
      const afterSplitKey = defaultValueOf(added.get(line - 1) ?? "") === "";
      return lone === undefined || afterSplitKey
        ? []
        : [
            `${file.path} adds the value ${lone} at line ${line}, which can be a default that turns its flag on. Set that default back to false there, then rerun the precheck`,
          ];
    });
  });
}
