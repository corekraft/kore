import { mainRoot, type CliDeps } from "../runtime/index.js";
import type { BudgetReport } from "./test-budget-reporter.js";

export async function checkoutOf(deps: CliDeps): Promise<string> {
  const git = await deps.runner.run("git", ["rev-parse", "--show-toplevel"], {
    cwd: deps.cwd,
  });
  const top = git.stdout.trim();
  return git.code === 0 && top !== "" ? top : deps.root();
}

async function readIfPresent(
  deps: CliDeps,
  path: string,
): Promise<string | undefined> {
  try {
    return await deps.fs.readFile(path);
  } catch (error) {
    if ((error as { code?: unknown }).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export async function loadReport(
  deps: CliDeps,
  path: string,
  checkout: string,
  packageDir: string,
): Promise<{ root: string; report: BudgetReport } | string> {
  const own = await readIfPresent(deps, path);
  if (own !== undefined) {
    return { root: checkout, report: JSON.parse(own) as BudgetReport };
  }
  const inside = path.startsWith(`${checkout}/`)
    ? path.slice(checkout.length + 1)
    : undefined;
  if (inside !== undefined) {
    const main = await mainRoot(deps);
    if (main !== undefined && main !== checkout) {
      const text = await readIfPresent(deps, `${main}/${inside}`);
      if (text !== undefined) {
        return { root: main, report: JSON.parse(text) as BudgetReport };
      }
    }
  }
  return `test-budget: no unit report at ${path}; run \`npm run test:unit\` in ${packageDir}, which writes it before this check reads it`;
}
