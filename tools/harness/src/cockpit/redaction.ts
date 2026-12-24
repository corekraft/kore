import { brokenRulesOf, isAllowedLink } from "./text-rules.js";

const COMMIT = /^[0-9a-f]{40}$/;
const TOKEN_RULES = ["token-fragment", "token-shape"];

export const REWORD_FIX =
  "Remove a token, an owner name, an email address, a network address or a file path, and reword a word that starts with / or a web address that is not an allowed link of https://github.com/corekraft/kore/. Then run the command again:";

export function isLeftOutLink(url: string): boolean {
  return url.startsWith("https://github.com/") && !isAllowedLink(url);
}

export function holdsToken(text: string): boolean {
  return brokenRulesOf(text, "snapshot").some((rule) =>
    TOKEN_RULES.includes(rule),
  );
}

export function findSecrets(snapshot: unknown): string[] {
  const found: string[] = [];
  collectRejected(snapshot, "$", "", found);
  return found;
}

function isRefused(text: string, field: string): boolean {
  if (field === "commit" && COMMIT.test(text)) {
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
