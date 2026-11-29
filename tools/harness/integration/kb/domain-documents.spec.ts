// Domain documents read end to end: the real flow, front matter and capability parsers on fake trees, the Prettier forms they accept and the problems they report. The unit specs test each parser alone; this one proves they run together, and that kb-check reports no new finding for a domain document.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { expect, test } from "vitest";
import {
  findings,
  readDomainDocuments,
  type TreeDeps,
} from "../../src/kb/index.js";

const CHARTER = "docs/domains/knowledge/CHARTER.md";
const CAPABILITIES = "docs/domains/knowledge/CAPABILITIES.md";

const tree = (docs: Record<string, string>): TreeDeps => ({
  files: () => Object.keys(docs),
  read: (path) => docs[path] ?? null,
});

/** A charter whose front matter is the given lines, with the usual document fields. */
function charter(owns: string): string {
  return `---
status: accepted
summary: The knowledge health check.
last-verified: 2026-11-29
${owns}
---

# Knowledge
`;
}

/** A capability list whose front matter is the given lines, with the usual document fields. */
function capabilities(list: string): string {
  return `---
status: accepted
summary: What the knowledge base offers.
last-verified: 2026-11-29
${list}
---

# Knowledge capabilities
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

const problemsOf = (docs: Record<string, string>) =>
  readDomainDocuments(tree(docs)).problems;

test("a charter's owns list reads as typed globs keyed by its domain folder", () => {
  const result = readDomainDocuments(
    tree({
      [CHARTER]: charter(
        `owns: ["tools/harness/src/kb/**", "docs/agents/domain.md"]`,
      ),
    }),
  );
  expect(result.problems).toEqual([]);
  expect(result.charters).toEqual([
    {
      file: CHARTER,
      domain: "knowledge",
      owns: ["tools/harness/src/kb/**", "docs/agents/domain.md"],
    },
  ]);
});

test("a flow list with a trailing comma reads the same as one without, the form Prettier writes", () => {
  const withComma = readDomainDocuments(
    tree({ [CHARTER]: charter(`owns: ["a/**", "b.md",]`) }),
  );
  const withoutComma = readDomainDocuments(
    tree({ [CHARTER]: charter(`owns: ["a/**", "b.md"]`) }),
  );
  expect(withComma.problems).toEqual([]);
  expect(withComma.charters).toEqual(withoutComma.charters);
});

test("a flow list Prettier breaks over several lines, with a trailing comma, reads its items", () => {
  const broken = charter(`owns:
  [
    "tools/harness/src/kb/**",
    'docs/agents/domain.md',
    bare/path.md,
  ]`);
  const result = readDomainDocuments(tree({ [CHARTER]: broken }));
  expect(result.problems).toEqual([]);
  expect(result.charters[0]?.owns).toEqual([
    "tools/harness/src/kb/**",
    "docs/agents/domain.md",
    "bare/path.md",
  ]);
});

test("a dormant charter may declare an empty owns list", () => {
  const result = readDomainDocuments(tree({ [CHARTER]: charter("owns: []") }));
  expect(result.problems).toEqual([]);
  expect(result.charters[0]?.owns).toEqual([]);
});

test("a capability list reads as typed records, trailing commas and all", () => {
  const result = readDomainDocuments(
    tree({ [CAPABILITIES]: capabilities(ONE_CAPABILITY) }),
  );
  expect(result.problems).toEqual([]);
  expect(result.capabilities).toEqual([
    {
      file: CAPABILITIES,
      domain: "knowledge",
      line: 5,
      id: "kb-check",
      title: "Knowledge health check",
      status: "built",
      flag: { kind: "flag", name: "kb.health" },
      products: ["kore-local"],
      items: [2278],
      decidedBy: [],
      environments: new Map([["local", "outcome 12"]]),
    },
  ]);
});

test("flag none reads with the reason that explains it", () => {
  const list = capabilities(`capabilities: [
  {
    id: kb-links,
    title: Link checking,
    status: proven,
    flag: none,
    flag-reason: "no-behaviour-change, predates flags",
    products: [kore-local],
    items: [],
    environments: {},
  },
]`);
  const result = readDomainDocuments(tree({ [CAPABILITIES]: list }));
  expect(result.problems).toEqual([]);
  expect(result.capabilities[0]?.flag).toEqual({
    kind: "none",
    reason: "no-behaviour-change, predates flags",
  });
  expect(result.capabilities[0]?.environments.size).toBe(0);
});

test("a kore-vps environment name is accepted beside local", () => {
  const list = capabilities(`capabilities: [
  {
    id: kb-check,
    title: Knowledge health check,
    status: live,
    flag: kb.health,
    products: [kore-local],
    items: [],
    environments: { local: "outcome 12", kore-vps: "flag.activated 2026-11-29", },
  },
]`);
  const result = readDomainDocuments(tree({ [CAPABILITIES]: list }));
  expect(result.problems).toEqual([]);
  expect(result.capabilities[0]?.environments).toEqual(
    new Map([
      ["local", "outcome 12"],
      ["kore-vps", "flag.activated 2026-11-29"],
    ]),
  );
});

test("a double-quoted value with an escape JSON does not know is a problem naming the file", () => {
  expect(problemsOf({ [CHARTER]: charter(`owns: ["a\\q/**"]`) })).toEqual([
    expect.objectContaining({
      file: CHARTER,
      message: expect.stringContaining("invalid double-quoted string"),
    }),
  ]);
});

test("a charter without owns, or with owns written as a bare string, is a problem naming the file", () => {
  expect(problemsOf({ [CHARTER]: charter("") })).toEqual([
    expect.objectContaining({
      file: CHARTER,
      message: expect.stringContaining("owns"),
      fix: expect.stringContaining("owns"),
    }),
  ]);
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

test("a list with two commas in a row is a problem, and a single trailing comma is not", () => {
  expect(problemsOf({ [CHARTER]: charter(`owns: ["a/**",, "b.md"]`) })).toEqual(
    [
      expect.objectContaining({
        file: CHARTER,
        message: expect.stringContaining("expected a value"),
      }),
    ],
  );
  expect(problemsOf({ [CHARTER]: charter(`owns: ["a/**", "b.md",]`) })).toEqual(
    [],
  );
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

test("files outside a charter, a capability list and the context map in a domain folder are not read", () => {
  const result = readDomainDocuments(
    tree({
      "docs/domains/knowledge/GLOSSARY.md": charter("owns: nope"),
      "docs/domains/knowledge/decisions/0001-x.md": charter("owns: nope"),
    }),
  );
  expect(result).toEqual({ charters: [], capabilities: [], problems: [] });
});

const BASE = {
  "docs/index.md": "",
  "docs/domains/context-map.md": "# Context map\n",
};

test("a malformed charter and capability list are kb-check findings, each naming its file, the capability and the fix", () => {
  const withBroken = findings(
    tree({
      ...BASE,
      [CHARTER]: charter("owns: nope"),
      [CAPABILITIES]: capabilities(
        ONE_CAPABILITY.replace("status: built", "status: shipped"),
      ),
    }),
  );
  // The context map has no front matter in this fixture, so its own finding is left out.
  expect(
    withBroken.filter((item) => item.file !== "docs/domains/context-map.md"),
  ).toEqual([
    {
      file: CAPABILITIES,
      line: 5,
      message:
        "capability kb-check: status shipped is not on the capability ladder",
      fix: "use one of decided, contract, built, proven, live",
    },
    {
      file: CHARTER,
      line: 5,
      message: "frontmatter owns is not a flow list",
      fix: 'write owns as a flow list of globs over tracked paths, e.g. owns: ["tools/harness/src/kb/**"]',
    },
  ]);
});

test("a valid charter and capability list add no kb-check finding either", () => {
  const withValid = findings(
    tree({
      ...BASE,
      [CHARTER]: charter(`owns: ["tools/harness/src/kb/**"]`),
      [CAPABILITIES]: capabilities(ONE_CAPABILITY),
    }),
  );
  expect(withValid).toEqual(findings(tree(BASE)));
});
