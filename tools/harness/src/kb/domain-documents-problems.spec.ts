// Malformed domain front matter is a problem that names its file and its fix, read through the kb public surface over a fake tree.
// Docs: docs/domains/context-map.md

import { expect, test } from "vitest";
import { readDomainDocuments } from "./index.js";
import {
  CAPABILITIES,
  CHARTER,
  ONE_CAPABILITY,
  capabilities,
  charter,
  tree,
} from "./domain-fixtures.js";

const problemsOf = (docs: Record<string, string>) =>
  readDomainDocuments(tree(docs)).problems;

test("a charter without owns is a problem naming the file and the fix", () => {
  expect(problemsOf({ [CHARTER]: charter("") })).toEqual([
    expect.objectContaining({
      file: CHARTER,
      message: expect.stringContaining("owns"),
      fix: expect.stringContaining("owns"),
    }),
  ]);
});

test("owns written as a bare string instead of a list is a problem", () => {
  expect(
    problemsOf({ [CHARTER]: charter("owns: tools/harness/src/kb/**") }),
  ).toEqual([
    expect.objectContaining({
      file: CHARTER,
      message: expect.stringContaining("owns is not a flow list"),
    }),
  ]);
});

test("an unclosed flow list is a problem, not a silent empty list", () => {
  expect(problemsOf({ [CHARTER]: charter(`owns: ["a/**", "b.md"`) })).toEqual([
    expect.objectContaining({
      file: CHARTER,
      message: expect.stringContaining("not closed"),
    }),
  ]);
});

test("a list with two commas in a row is a problem, a single trailing comma is not", () => {
  expect(problemsOf({ [CHARTER]: charter(`owns: ["a/**",, "b.md"]`) })).toEqual(
    [expect.objectContaining({ file: CHARTER, message: expect.any(String) })],
  );
});

test("a double-quoted value with an escape JSON does not know is a problem, not a silent value", () => {
  expect(problemsOf({ [CHARTER]: charter(`owns: ["a\\q/**"]`) })).toEqual([
    expect.objectContaining({
      file: CHARTER,
      message: expect.stringContaining("invalid double-quoted string"),
    }),
  ]);
});

test("a document without front matter is a problem naming the file", () => {
  expect(problemsOf({ [CHARTER]: "# Knowledge\n" })).toEqual([
    expect.objectContaining({
      file: CHARTER,
      message: "frontmatter is missing",
      fix: expect.any(String),
    }),
  ]);
});

test("a capability with an unknown status is a problem that lists the ladder", () => {
  const list = capabilities(
    ONE_CAPABILITY.replace("status: built", "status: shipped"),
  );
  expect(problemsOf({ [CAPABILITIES]: list })).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      message: expect.stringContaining("shipped"),
      fix: expect.stringContaining("decided"),
    }),
  ]);
});

test("flag none without flag-reason is a problem", () => {
  const list = capabilities(`capabilities: [
  {
    id: kb-links,
    title: Link checking,
    status: built,
    flag: none,
    products: [kore-local],
    items: [],
    environments: {},
  },
]`);
  expect(problemsOf({ [CAPABILITIES]: list })).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      message: expect.stringContaining("flag-reason"),
    }),
  ]);
});

test("a flag-reason beside a named flag is a problem, since it only explains a missing flag", () => {
  const list = capabilities(
    ONE_CAPABILITY.replace(
      "flag: kb.health,",
      "flag: kb.health, flag-reason: none needed,",
    ),
  );
  expect(problemsOf({ [CAPABILITIES]: list })).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      message: expect.stringContaining("flag-reason"),
    }),
  ]);
});

test("a capability with an unknown key is a problem naming the key", () => {
  const list = capabilities(
    ONE_CAPABILITY.replace("items: [2278,],", "items: [2278,], colour: red,"),
  );
  expect(problemsOf({ [CAPABILITIES]: list })).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      message: expect.stringContaining("colour"),
    }),
  ]);
});

test("items that are not issue numbers are a problem", () => {
  const list = capabilities(
    ONE_CAPABILITY.replace("items: [2278,]", "items: [a2278]"),
  );
  expect(problemsOf({ [CAPABILITIES]: list })).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      message: expect.stringContaining("items"),
    }),
  ]);
});

test("an environment with an empty evidence string or a malformed name is a problem", () => {
  const empty = capabilities(ONE_CAPABILITY.replace(`"outcome 12"`, `""`));
  const badName = capabilities(ONE_CAPABILITY.replace("local: ", "Local: "));
  expect(problemsOf({ [CAPABILITIES]: empty })).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      message: expect.stringContaining("environments"),
    }),
  ]);
  expect(problemsOf({ [CAPABILITIES]: badName })).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      message: expect.stringContaining("Local"),
    }),
  ]);
});

test("a capability id that another domain already uses is a problem on the later file", () => {
  const other = "docs/domains/telemetry/CAPABILITIES.md";
  const result = readDomainDocuments(
    tree({
      [CAPABILITIES]: capabilities(ONE_CAPABILITY),
      [other]: capabilities(ONE_CAPABILITY),
    }),
  );
  expect(result.capabilities).toHaveLength(2);
  expect(result.problems).toEqual([
    expect.objectContaining({
      file: other,
      message: expect.stringContaining("kb-check"),
    }),
  ]);
});

test("a flow map that repeats a key is a problem", () => {
  const list = capabilities(
    ONE_CAPABILITY.replace("items: [2278,],", "items: [2278,], items: [],"),
  );
  expect(problemsOf({ [CAPABILITIES]: list })).toEqual([
    expect.objectContaining({
      file: CAPABILITIES,
      message: expect.stringContaining("items"),
    }),
  ]);
});

test("files outside a charter and a capability list in a domain folder are not read", () => {
  const result = readDomainDocuments(
    tree({
      "docs/domains/context-map.md": charter("owns: nope"),
      "docs/domains/knowledge/GLOSSARY.md": charter("owns: nope"),
      "docs/domains/knowledge/decisions/0001-x.md": charter("owns: nope"),
    }),
  );
  expect(result).toEqual({ charters: [], capabilities: [], problems: [] });
});
