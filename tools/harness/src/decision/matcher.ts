import { SECRET_PATH } from "../hook/index.js";
import { hardLimit } from "./hard-limits.js";
import { reservedCategory } from "./reserved.js";

export const ADVISOR_FILES = "advisor-files";

export const SECRET_PATH_RULE = "secret-path";

const ADVISOR_OWN_FILES =
  /\bdecision\/[\w.-]+|\bagents\/advisor\b|\bdecision-commands\b/;

export function matchedBy(text: string, charterOn = false): string | undefined {
  if (!charterOn && ADVISOR_OWN_FILES.test(text)) {
    return ADVISOR_FILES;
  }
  if (SECRET_PATH.test(text)) {
    return SECRET_PATH_RULE;
  }
  return charterOn ? hardLimit(text) : reservedCategory(text);
}
