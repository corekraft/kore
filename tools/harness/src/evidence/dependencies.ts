import { JudgeError } from "../judge/index.js";
import type { Runner } from "../runtime/index.js";

const PACKAGES = ["tools/kore", "tools/harness"];
const EXTRA_ROOTS_BY_PACKAGE: Readonly<Record<string, readonly string[]>> = {
  "tools/harness": [
    "ast-grep/",
    ".claude/",
    "AGENTS.md",
    ".github/pull_request_template.md",
  ],
  "tools/kore": ["infra/", "ast-grep/"],
};

export function touchedPackages(
  paths: readonly string[],
  packages: readonly string[] = PACKAGES,
): string[] {
  return packages.filter((pkg) => {
    const roots = [`${pkg}/`, ...(EXTRA_ROOTS_BY_PACKAGE[pkg] ?? [])];
    return paths.some((path) => roots.some((root) => path.startsWith(root)));
  });
}

export interface CheckoutAt {
  label: "head" | "merge base";
  commit: string;
}

export async function installDependencies(
  runner: Runner,
  dir: string,
  pr: number,
  checkout: CheckoutAt,
  packages: readonly string[],
): Promise<void> {
  for (const pkg of packages) {
    const done = await runner.run(
      "npm",
      ["ci", "--prefix", pkg, "--ignore-scripts", "--prefer-offline"],
      { cwd: dir },
    );
    if (done.code !== 0) {
      throw new JudgeError(
        `Cannot install the ${pkg} dependencies in the checkout of PR #${pr}'s ${checkout.label} ${checkout.commit.slice(0, 12)}: npm ci exited ${done.code}: ${done.stderr.trim() || "no output"}. Commands in that package cannot run without them, so none ran; check that ${pkg}/package-lock.json matches its package.json and the npm registry is reachable, then rerun harness pr evidence.`,
      );
    }
  }
}
