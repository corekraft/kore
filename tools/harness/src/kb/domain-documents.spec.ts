// The domain documents' front matter: charter `owns:` globs and the capability list, read through the kb public surface over a fake tree.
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
      id: "kb-check",
      title: "Knowledge health check",
      status: "built",
      flag: { kind: "flag", name: "kb.health" },
      products: ["kore-local"],
      items: [2278],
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
