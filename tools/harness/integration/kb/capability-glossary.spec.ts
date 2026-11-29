// Capability and glossary checks end to end: the real capability and glossary readers, the capability and glossary check, and kb-check's report run together over fake trees, and the repository's own domain documents. A capability with no flag or no products, a `flag: none` with no reason, and an id two domains use are errors; a term one glossary defines twice is an error, and a term two glossaries define is a pair, not an error (ADR 0193). The unit specs test each part alone; this one proves they run together (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { spawnSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import { domains } from "../../src/cli/index.js";
import { findings, run, type TreeDeps } from "../../src/kb/index.js";
import { cleanGitEnv, fakeDeps, type Tree } from "../../src/testing/index.js";

const IMAGES_CAPABILITIES = "docs/domains/images/CAPABILITIES.md";
const APP_RELEASE_CAPABILITIES = "docs/domains/app-release/CAPABILITIES.md";
const IMAGES_GLOSSARY = "docs/domains/images/GLOSSARY.md";
const APP_RELEASE_GLOSSARY = "docs/domains/app-release/GLOSSARY.md";
const CONTEXT_MAP = "docs/domains/context-map.md";

const FIX_FIELD =
  "add flag: to the capability; every capability carries each field the list names";
const FIX_TERM =
  "keep one definition; a term with two meanings is listed as a pair in docs/domains/context-map.md";

/** The context map: the platform charter, which owns every path so no file is unowned. */
const CONTEXT_MAP_FILE = `---
status: active
summary: The domains.
last-verified: 2026-11-29
owns: ["**"]
---

# Context map
`;

/** A CAPABILITIES.md whose capabilities list is the given lines, from line 5 on. */
function capabilities(list: string): string {
  return `---
status: accepted
summary: What the images domain offers.
last-verified: 2026-11-29
${list}
---

# Capabilities
`;
}

/** One built capability in the Prettier form (trailing commas), with a flag, a product, an issue and a local environment. */
const ONE_CAPABILITY = `capabilities: [
  {
    id: kb-check,
    title: Knowledge health check,
    status: built,
    flag: kb.health,
    products: [kore-local,],
    items: [2278,],
    environments: { local: "outcome 12", },
  },
]`;

/** Runs kb-check over the fake tree and returns its exit status and every line it printed. */
async function kbCheck(tree: Tree) {
  const lines: string[] = [];
  const status = await run(["--strict"], fakeDeps(tree), (line) =>
    lines.push(line),
  );
  return { status, lines };
}

it("a capability with no flag is an error that names the file, the capability and the fix", async () => {
  const { status, lines } = await kbCheck({
    "docs/index.md": "",
    [CONTEXT_MAP]: CONTEXT_MAP_FILE,
    [IMAGES_CAPABILITIES]: capabilities(
      ONE_CAPABILITY.replace("    flag: kb.health,\n", ""),
    ),
  });
  expect(status).toBe(1);
  expect(lines).toEqual([
    `${IMAGES_CAPABILITIES}:5: capability kb-check: flag is missing; ${FIX_FIELD}`,
    "kb-check: 1 finding",
  ]);
});

it("a flag none with no flag-reason is an error, and a flag none with its reason is not", async () => {
  const none = ONE_CAPABILITY.replace("flag: kb.health", "flag: none");
  const { status, lines } = await kbCheck({
    "docs/index.md": "",
    [CONTEXT_MAP]: CONTEXT_MAP_FILE,
    [IMAGES_CAPABILITIES]: capabilities(none),
  });
  expect(status).toBe(1);
  expect(lines).toEqual([
    `${IMAGES_CAPABILITIES}:5: capability kb-check: flag none has no flag-reason; add flag-reason: with why no flag guards it; only no-behaviour-change or pre-flag capabilities may use none`,
    "kb-check: 1 finding",
  ]);

  const reasoned = await kbCheck({
    "docs/index.md": "",
    [CONTEXT_MAP]: CONTEXT_MAP_FILE,
    [IMAGES_CAPABILITIES]: capabilities(
      none.replace(
        "    products:",
        '    flag-reason: "no flag guards a pure refactor",\n    products:',
      ),
    ),
  });
  expect(reasoned.status).toBe(0);
  expect(reasoned.lines).toEqual(["kb-check: clean"]);
});

it("a capability with no products is an error naming the capability", async () => {
  const { status, lines } = await kbCheck({
    "docs/index.md": "",
    [CONTEXT_MAP]: CONTEXT_MAP_FILE,
    [IMAGES_CAPABILITIES]: capabilities(
      ONE_CAPABILITY.replace("products: [kore-local,],", ""),
    ),
  });
  expect(status).toBe(1);
  expect(lines[0]).toBe(
    `${IMAGES_CAPABILITIES}:5: capability kb-check: products is missing; add products: [ ... ] to the capability; every capability carries each field the list names`,
  );
});

it("a capability id another domain already uses is an error on the later file", async () => {
  const { status, lines } = await kbCheck({
    "docs/index.md": "",
    [CONTEXT_MAP]: CONTEXT_MAP_FILE,
    [APP_RELEASE_CAPABILITIES]: capabilities(ONE_CAPABILITY),
    [IMAGES_CAPABILITIES]: capabilities(ONE_CAPABILITY),
  });
  expect(status).toBe(1);
  expect(lines).toEqual([
    `${IMAGES_CAPABILITIES}:5: capability kb-check is already defined in ${APP_RELEASE_CAPABILITIES}; give each capability an id no other domain uses`,
    "kb-check: 1 finding",
  ]);
});

it("a term one glossary defines twice is an error at its second definition, naming the first line", async () => {
  const { status, lines } = await kbCheck({
    "docs/index.md": "",
    [CONTEXT_MAP]: CONTEXT_MAP_FILE,
    [IMAGES_GLOSSARY]:
      "# Images\n\n**Candidate**:\nA signed image.\n\n**Candidate**:\nAgain.\n",
  });
  expect(status).toBe(1);
  expect(lines).toEqual([
    `${IMAGES_GLOSSARY}:6: term Candidate is defined twice in this glossary, first at line 3; ${FIX_TERM}`,
    "kb-check: 1 finding",
  ]);
});

it("the same term in two domains' glossaries is a pair, not an error: kb-check exits 0", async () => {
  const definition = "# Glossary\n\n**Candidate**:\nA signed image.\n";
  const { status, lines } = await kbCheck({
    "docs/index.md": "",
    [CONTEXT_MAP]: CONTEXT_MAP_FILE,
    [IMAGES_GLOSSARY]: definition,
    [APP_RELEASE_GLOSSARY]: definition,
  });
  expect(status).toBe(0);
  expect(lines).toEqual(["kb-check: clean"]);
});

it("a valid capability list and a glossary with each term once add no finding", async () => {
  const { status, lines } = await kbCheck({
    "docs/index.md": "",
    [CONTEXT_MAP]: CONTEXT_MAP_FILE,
    [IMAGES_CAPABILITIES]: capabilities(ONE_CAPABILITY),
    [IMAGES_GLOSSARY]: "# Images\n\n**Candidate**:\nA signed image.\n",
  });
  expect(status).toBe(0);
  expect(lines).toEqual(["kb-check: clean"]);
});

/** The repository's tracked files and their text, read as the hook reads them. */
function repositoryDeps(): TreeDeps {
  const repo = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
  const listed = spawnSync(
    "git",
    ["ls-files", "--cached", "--others", "--exclude-standard", "-z"],
    { cwd: repo, encoding: "utf8", env: cleanGitEnv() },
  );
  const files = listed.stdout.split("\0").filter(Boolean);
  return {
    files: () => files,
    // A listed directory (a nested worktree) has no text, as the hook's own reader skips it.
    read: (path) => {
      const full = resolve(repo, path);
      return statSync(full, { throwIfNoEntry: false })?.isFile()
        ? readFileSync(full, "utf8")
        : null;
    },
    commands: () => domains,
  };
}

it("the repository's domain documents have no capability or glossary finding", () => {
  const problems = findings(repositoryDeps()).filter((item) =>
    item.file.startsWith("docs/domains/"),
  );
  expect(problems).toEqual([]);
});
