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
  return [...findBrokenRules(snapshot).keys()];
}

export function findBrokenRules(snapshot: unknown): Map<string, string[]> {
  const found = new Map<string, string[]>();
  collectRejected(snapshot, "$", "", found);
  return found;
}

function rulesBrokenBy(text: string, field: string): string[] {
  if (isCommitValue(text, field)) {
    return [];
  }
  return brokenRulesOf(text, "snapshot");
}

function collectRejected(
  node: unknown,
  place: string,
  field: string,
  found: Map<string, string[]>,
): void {
  if (typeof node === "string") {
    const rules = rulesBrokenBy(node, field);
    if (rules.length > 0) {
      found.set(place, rules);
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
      const rules = rulesBrokenBy(key, "");
      const child = `${place}.${rules.length > 0 ? `<key ${index + 1}>` : key}`;
      if (rules.length > 0) {
        found.set(child, rules);
      }
      collectRejected(value, child, key, found);
    });
  }
}
