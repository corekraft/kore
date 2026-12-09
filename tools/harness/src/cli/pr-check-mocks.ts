import { FlagError } from "../flag/index.js";
import { MockLintError, mockFindings, mockLintOn } from "../hook/index.js";
import type { AuditFinding } from "../judge/index.js";
import type { CliDeps } from "../runtime/index.js";

const ITEM = "unit-spec-mock";
const BASE = "origin/main";

async function fetchMain(deps: CliDeps, root: string): Promise<void> {
  const fetched = await deps.runner.run(
    "git",
    ["fetch", "--quiet", "origin", "main"],
    { cwd: root },
  );
  if (fetched.code !== 0) {
    throw new MockLintError(
      `\`git fetch origin main\` failed: ${fetched.stderr.trim()}. Restore access to origin, then rerun`,
    );
  }
}

export async function mockAudits(
  deps: CliDeps,
  root: string,
  head: string | undefined,
): Promise<AuditFinding[]> {
  if (head === undefined) {
    return [];
  }
  try {
    if (!(await mockLintOn(deps.fs, root))) {
      return [];
    }
    await fetchMain(deps, root);
    const found = await mockFindings(deps, root, { base: BASE, head });
    return found.map(({ file, line, key, detail }) => ({
      item: ITEM,
      file,
      line,
      detail: `${key}: ${detail}`,
      fix: "mock the dependency in the spec, since a unit test tests one unit alone",
    }));
  } catch (error) {
    if (!(error instanceof MockLintError || error instanceof FlagError)) {
      throw error;
    }
    return [
      {
        item: ITEM,
        file: "the audit",
        detail: `did not run: ${error.message}`,
        fix: `run harness hook unit-spec-mocks --base ${BASE} --head ${head} --strict`,
      },
    ];
  }
}
