import { JudgeError } from "../judge/index.js";
import { checkedBy, nameable, refusalOf } from "./pr-from-result-rule.js";

export function checkedFiles(body: string, paths: readonly string[]): void {
  checkedPaths(paths, checkedBy(body));
}

function checkedPaths(
  paths: readonly string[],
  entries: readonly string[],
): void {
  paths.forEach((path, index) => {
    const refusal = refusalOf(entries, path);
    if (refusal === undefined) {
      return;
    }
    const shown = nameable(path)
      ? `The changed file ${path}`
      : `The changed file number ${index + 1} of the result`;
    if (refusal === "unnamed") {
      throw new JudgeError(
        `${shown} is not named by the section Files of the ticket, so nothing was unpacked; name it in the section Files or remove it from the result, then rerun.`,
      );
    }
    throw new JudgeError(
      `${shown} is refused by a fixed rule, so nothing was unpacked; remove it from the result, then rerun.`,
    );
  });
}
