import { expect, it } from "vitest";
import { run } from "../../src/kb/index.js";
import { fakeDeps, type Tree } from "../../src/testing/index.js";

const CONTEXT_MAP = "docs/domains/context-map.md";
const KNOWLEDGE = "docs/domains/knowledge/CHARTER.md";

function charterFile(owns: string): string {
  return `---
status: accepted
summary: Owns its code.
last-verified: 2026-11-29
${owns}
---

# Charter
`;
}

function treeWith(owns: string): Tree {
  return {
    "docs/index.md": "",
    [CONTEXT_MAP]: charterFile(`owns: ["docs/index.md", "${CONTEXT_MAP}"]`),
    [KNOWLEDGE]: charterFile(owns),
  };
}

async function kbCheck(tree: Tree, argv: string[]) {
  const lines: string[] = [];
  const status = await run(argv, fakeDeps(tree), (line) => lines.push(line));
  return { status, lines };
}

it("a charter whose owns: is not a flow list makes kb-check --strict exit 1, printing the charter's path, line and the parser's fix", async () => {
  const { status, lines } = await kbCheck(
    treeWith("owns: tools/harness/src/kb/**"),
    ["--strict"],
  );
  expect(status).toBe(1);
  expect(lines).toEqual([
    `${KNOWLEDGE}:5: frontmatter owns is not a flow list; write owns as a flow list of globs over tracked paths, e.g. owns: ["tools/harness/src/kb/**"]`,
    "warning: .:1: 1 tracked file is owned by no charter, by top-level directory: docs 1; example: docs/domains/knowledge/CHARTER.md; add a glob for each to a charter's owns: (harness hook kb-check --list-unowned names every file)",
    "kb-check: 1 finding",
    "kb-check: 1 domain warning (warn only)",
  ]);
});

it("the same charter with owns: as a flow list passes kb-check --strict, so the malformed owns: is what fails", async () => {
  const { status, lines } = await kbCheck(
    treeWith(`owns: ["tools/harness/src/kb/**", "${KNOWLEDGE}"]`),
    ["--strict"],
  );
  expect(status).toBe(0);
  expect(lines).toEqual(["kb-check: clean"]);
});
