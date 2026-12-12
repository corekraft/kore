import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "vitest";
import {
  harnessReadsIn,
  koreListPattern,
  unlistedReadFailures,
} from "./harness-reads-support.js";
import { operationsPages } from "./operations-pages-support.js";

const root = new URL("../../../../", import.meta.url);
const integrationDir = new URL("tools/kore/integration/", root);
const checkFiles = new Set([
  "tools/kore/integration/diagnostics/harness-reads.spec.ts",
  "tools/kore/integration/diagnostics/harness-reads-support.ts",
]);

const read = (path: string): string =>
  readFileSync(new URL(path, root), "utf8");

const workflow = read(".github/workflows/integration.yml");
const pageTexts = operationsPages.map(read);

const sources = readdirSync(integrationDir, {
  encoding: "utf8",
  recursive: true,
})
  .map((name) => `tools/kore/integration/${name}`)
  .filter((path) => path.endsWith(".ts") && !checkFiles.has(path))
  .map((spec) => ({
    spec,
    source: readFileSync(new URL(spec, root), "utf8"),
  }));

const readsOfTheTier = (): ReturnType<typeof harnessReadsIn> =>
  sources.flatMap(({ spec, source }) =>
    harnessReadsIn({ spec, source, pageTexts }),
  );

const fixtureSpec = "tools/kore/integration/config/fixture.spec.ts";
const fixtureList = koreListPattern(
  String.raw`      kore_paths='^(tools/kore/|tools/harness/src/session/panes-core\.ts$)'`,
);

const failuresOf = (source: string, listed = fixtureList): string[] =>
  unlistedReadFailures(
    harnessReadsIn({ spec: fixtureSpec, source, pageTexts: [] }),
    listed,
  );

test("every tools/harness file the kore tier reads is named by the integration-kore path list, or is only checked for existence", () => {
  assert.deepEqual(
    unlistedReadFailures(readsOfTheTier(), koreListPattern(workflow)),
    [],
  );
});

test("the scan finds the harness file that the operations docs check for existence, through the page that names it", () => {
  assert.ok(
    readsOfTheTier().some(
      (harnessRead) =>
        harnessRead.spec ===
          "tools/kore/integration/diagnostics/operations-docs.spec.ts" &&
        harnessRead.path ===
          "tools/harness/src/hook/workflow-permissions.spec.ts" &&
        harnessRead.kind === "existence",
    ),
  );
});

test("an existence check of a harness file that the path list does not name passes, because deleting that file already starts the tier", () => {
  const source = `assert.ok(existsSync(new URL("tools/harness/src/new.ts", root)));`;
  assert.deepEqual(
    harnessReadsIn({ spec: fixtureSpec, source, pageTexts: [] }),
    [
      {
        spec: fixtureSpec,
        path: "tools/harness/src/new.ts",
        kind: "existence",
      },
    ],
  );
  assert.deepEqual(failuresOf(source), []);
});

test("a content read of a harness file that the path list does not name fails, and the failure names the path and the spec", () => {
  const source = `const text = readFileSync(new URL("tools/harness/src/new.ts", root), "utf8");`;
  const failures = failuresOf(source);
  const message = failures.join("\n");
  assert.equal(failures.length, 1);
  assert.ok(message.includes("tools/harness/src/new.ts"), message);
  assert.ok(message.includes(fixtureSpec), message);
});

test("a content read of a harness file that the path list names passes", () => {
  const source = `const text = readRoot("tools/harness/src/session/panes-core.ts");`;
  assert.deepEqual(failuresOf(source), []);
});

test("a directory listing of a harness folder is a content read, so the path list must name it", () => {
  const source = `const names = readdirSync(new URL("tools/harness/src", root));`;
  assert.equal(failuresOf(source).length, 1);
});

test("a harness path held in a constant and then read is a content read, so the path list must name it", () => {
  const source = `const path = "tools/harness/src/new.ts";\nconst text = readRoot(path);`;
  const failures = failuresOf(source);
  assert.equal(failures.length, 1);
  assert.ok(failures.join("\n").includes("tools/harness/src/new.ts"));
});

test("a harness path passed to a call that reads no file is not a read", () => {
  const source = `const out = commands(["tools/harness/src/x.ts"]);`;
  assert.deepEqual(
    harnessReadsIn({ spec: fixtureSpec, source, pageTexts: [] }),
    [],
  );
});

test("a page-named harness file that the operations docs check only for existence passes", () => {
  const docs = "`tools/harness/src/new.ts`";
  const source = `import { operationsPages } from "./operations-pages-support.js";\nassert.ok(existsSync(new URL(span, root)));`;
  assert.deepEqual(
    unlistedReadFailures(
      harnessReadsIn({ spec: fixtureSpec, source, pageTexts: [docs] }),
      fixtureList,
    ),
    [],
  );
});

test("a page-named harness file that the operations docs read as content fails, and the failure names the spec", () => {
  const docs = "`tools/harness/src/new.ts`";
  const source = `import { operationsPages } from "./operations-pages-support.js";\nconst text = readFileSync(new URL(span, root), "utf8");`;
  const failures = unlistedReadFailures(
    harnessReadsIn({ spec: fixtureSpec, source, pageTexts: [docs] }),
    fixtureList,
  );
  const message = failures.join("\n");
  assert.equal(failures.length, 1);
  assert.ok(message.includes(fixtureSpec), message);
  assert.ok(message.includes("tools/harness/src/new.ts"), message);
});

test("a page-named harness file that the operations docs check for existence and also read as content fails", () => {
  const docs = "`tools/harness/src/new.ts`";
  const source = `import { operationsPages } from "./operations-pages-support.js";\nassert.ok(existsSync(new URL(span, root)));\nconst text = readFileSync(new URL(span, root), "utf8");`;
  assert.equal(
    unlistedReadFailures(
      harnessReadsIn({ spec: fixtureSpec, source, pageTexts: [docs] }),
      fixtureList,
    ).length,
    1,
  );
});

test("the path list is the kore filter in the workflow, and a workflow without one fails with the file to fix", () => {
  assert.match(
    "tools/harness/src/session/panes-core.ts",
    koreListPattern(workflow),
  );
  assert.doesNotMatch("tools/harness/src/x.ts", koreListPattern(workflow));
  assert.throws(
    () => koreListPattern("name: integration"),
    /kore_paths.*\.github\/workflows\/integration\.yml/s,
  );
});
