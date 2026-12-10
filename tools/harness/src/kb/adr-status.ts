import { ADR } from "./adr-pattern.js";
import { frontmatter } from "./markdown.js";
import type { AdrLookup } from "./vision-check.js";

export function adrLookup(
  files: readonly string[],
  read: (path: string) => string | null,
): AdrLookup {
  return (number) => {
    const adrFile = files.find(
      (name) =>
        ADR.test(name) &&
        name.slice(name.lastIndexOf("/") + 1).startsWith(`${number}-`),
    );
    const keys = adrFile
      ? frontmatter(adrFile, read(adrFile) ?? "")?.keys
      : null;
    const status = keys?.get("status")?.value;
    if (!keys || status === undefined) {
      return null;
    }
    const replacement = keys.get("superseded-by")?.value;
    return {
      status,
      supersededBy: replacement && /(\d{4})-/.exec(replacement)?.[1],
    };
  };
}
