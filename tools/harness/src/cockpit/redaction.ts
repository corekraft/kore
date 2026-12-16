const REJECTED_PATTERNS = [
  "ghp_",
  "github_pat_",
  "-----BEGIN",
  "/home/",
  "/Users/",
  "~/",
];

export function findSecrets(snapshot: unknown): string[] {
  const found: string[] = [];
  collectRejected(snapshot, "$", found);
  return found;
}

function collectRejected(node: unknown, path: string, found: string[]): void {
  if (typeof node === "string") {
    if (REJECTED_PATTERNS.some((pattern) => node.includes(pattern))) {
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
