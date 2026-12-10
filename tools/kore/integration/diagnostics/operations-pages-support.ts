export const operationsPages = [
  "docs/operations/support-and-upgrades.md",
  "docs/operations/registry.md",
  "docs/operations/signing-and-keys.md",
  "docs/operations/trust-and-rotation.md",
  "docs/operations/policy-changes.md",
  "docs/operations/resource-budgets.md",
  "docs/guides/operator.md",
  "docs/guides/contributor.md",
  "docs/guides/troubleshooting.md",
  "docs/guides/application-onboarding.md",
];

export const repositoryPathPattern =
  /^(?:infra|docs|tools|\.github|\.claude|skills|apps)\/[\w./-]+$/;

export function repositoryPathSpans(markdown: string): string[] {
  return [...markdown.matchAll(/`([^`\n]+)`/g)]
    .map(([, span]) => span ?? "")
    .filter((span) => repositoryPathPattern.test(span));
}
