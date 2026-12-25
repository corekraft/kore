const TOKEN_FRAGMENTS = ["ghp_", "github_pat_", "-----BEGIN"];
const REJECTED_PATTERNS = [...TOKEN_FRAGMENTS, "/home/", "/Users/", "~/"];
const ALLOWED_ADDRESS = /https:\/\/github\.com\/corekraft\/[\w./-]*/g;
const PATH_START = /(?<![\p{L}\p{Nd}])\/[^\s/]/u;

export const REWORD_FIX =
  "Remove a token, an owner name, an email address or a file path, and reword a word that starts with / or a web address outside https://github.com/corekraft/. Then run the command again:";

export function isOtherOwnerLink(url: string): boolean {
  const github = "https://github.com/";
  return url.startsWith(github) && !url.startsWith(`${github}corekraft/`);
}

export function outsideAllowedAddresses(text: string): string {
  return text.replace(ALLOWED_ADDRESS, " ");
}

export function holdsPathStart(text: string): boolean {
  return PATH_START.test(outsideAllowedAddresses(text));
}

export function holdsTokenFragment(text: string): boolean {
  return TOKEN_FRAGMENTS.some((fragment) => text.includes(fragment));
}

export function findSecrets(snapshot: unknown): string[] {
  const found: string[] = [];
  collectRejected(snapshot, "$", found);
  return found;
}

function collectRejected(node: unknown, path: string, found: string[]): void {
  if (typeof node === "string") {
    if (
      REJECTED_PATTERNS.some((pattern) => node.includes(pattern)) ||
      holdsPathStart(node)
    ) {
      found.push(path);
    }
    return;
  }
  if (Array.isArray(node)) {
    node.forEach((item, index) =>
      collectRejected(item, `${path}[${index}]`, found),
    );
    return;
  }
  if (typeof node === "object" && node !== null) {
    for (const [key, value] of Object.entries(node)) {
      collectRejected(value, `${path}.${key}`, found);
    }
  }
}
