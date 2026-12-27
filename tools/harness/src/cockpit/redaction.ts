import { brokenRulesOf, isAllowedLink, isCommitValue } from "./text-rules.js";

export const REWORD_FIX =
  "Remove a token, an owner name, an email address, a network address or a file path, and reword a word that starts with / or a web address that is not an allowed link of https://github.com/corekraft/kore/. Then run the command again:";

const WEB_ADDRESS_START = /^https:[\\/]*github\.com[\\/]/iu;

export function isLeftOutLink(url: string): boolean {
  return (
    !isAllowedLink(url) && (WEB_ADDRESS_START.test(url) || !URL.canParse(url))
  );
}

export function holdsTokenFragment(text: string): boolean {
  return brokenRulesOf(text, "snapshot").includes("token-fragment");
}

export function findSecrets(snapshot: unknown): string[] {
  const found: string[] = [];
  collectRejected(snapshot, "$", "", found);
  return found;
}

function isRefused(text: string, field: string): boolean {
  if (isCommitValue(text, field)) {
    return false;
  }
  return brokenRulesOf(text, "snapshot").length > 0;
}

function collectRejected(
  node: unknown,
  place: string,
  field: string,
  found: string[],
): void {
  if (typeof node === "string") {
    if (isRefused(node, field)) {
      found.push(place);
    }
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, index) =>
      collectRejected(item, `${place}[${index}]`, field, found),
    );
    return;
  }
  if (typeof node === "object" && node !== null) {
    Object.entries(node).forEach(([key, value], index) => {
      const refused = isRefused(key, "");
      const child = `${place}.${refused ? `<key ${index + 1}>` : key}`;
      if (refused) {
        found.push(child);
      }
      collectRejected(value, child, key, found);
    });
  }
}
