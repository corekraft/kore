const TOKEN_FRAGMENTS = ["ghp_", "github_pat_", "-----BEGIN"];
const REJECTED_PATTERNS = [...TOKEN_FRAGMENTS, "/home/", "/Users/", "~/"];
const WEB_ADDRESS = /https:[\\/]*github\.com[\\/]\S*/gi;
const ADDRESS_START = /(?=https:[\\/]*github\.com[\\/])/i;
const CORE_LEADING_ADDRESS =
  /^https:[\\/]*github\.com[\\/]corekraft[\\/][\w./\\-]*/i;
const PATH_START = /(?<![\p{L}\p{Nd}])\/[^\s/]/u;
const GITHUB_PREFIX = "https://github.com/";
const CORE_PREFIX = "https://github.com/corekraft/";

export const REWORD_FIX =
  "Remove a token, an owner name, an email address or a file path, and reword a word that starts with / or a web address outside https://github.com/corekraft/. Then run the command again:";

function resolvedAddress(address: string): string | null {
  try {
    return new URL(address).href;
  } catch {
    return null;
  }
}

function resolvesIntoCore(address: string): boolean {
  const href = resolvedAddress(address);
  return href !== null && href.startsWith(CORE_PREFIX);
}

export function isOtherOwnerLink(url: string): boolean {
  const href = resolvedAddress(url);
  if (href === null) {
    return true;
  }
  return href.startsWith(GITHUB_PREFIX) && !href.startsWith(CORE_PREFIX);
}

function allowedPart(address: string): string {
  return resolvesIntoCore(address)
    ? address.replace(CORE_LEADING_ADDRESS, " ")
    : address;
}

function addressesIn(token: string): string[] {
  return token.split(ADDRESS_START);
}

export function outsideAllowedAddresses(text: string): string {
  return text.replace(WEB_ADDRESS, (token) =>
    addressesIn(token).map(allowedPart).join(""),
  );
}

export function holdsOtherOwnerAddress(text: string): boolean {
  return (text.match(WEB_ADDRESS) ?? []).some((token) =>
    addressesIn(token).some((address) => !resolvesIntoCore(address)),
  );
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
      holdsPathStart(node) ||
      holdsOtherOwnerAddress(node)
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
