// One capability's map read into a record: each field's rule, and the problem each breach reports.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { expect, test, vi } from "vitest";
import { readCapability } from "./domain-capabilities.js";
import type { Flow } from "./flow-value.js";

vi.mock("./markdown.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markdown.js")>()),
  finding: vi.fn(
    (file: string, line: number, message: string, fix: string) => ({
      file,
      line,
      message,
      fix,
    }),
  ),
}));

/** The fields of one well-formed built capability, as the flow parser would read them. */
function fields(overrides: Record<string, Flow> = {}): Map<string, Flow> {
  return new Map<string, Flow>([
    ["id", "kb-check"],
    ["title", "Knowledge health check"],
    ["status", "built"],
    ["flag", "kb.health"],
    ["products", ["kore-local"]],
    ["items", ["2278"]],
    ["environments", new Map([["local", "outcome 12"]])],
    ...Object.entries(overrides),
  ]);
}

/** The ADRs the tree holds, by number, with each one's status. */
const ADRS: ReadonlyMap<number, string> = new Map([
  [193, "accepted"],
  [190, "superseded"],
]);

const read = (map: Map<string, Flow>) =>
  readCapability(
    "docs/domains/knowledge/CAPABILITIES.md",
    "knowledge",
    5,
    map,
    ADRS,
  );

test("a complete capability reads into a record for its domain and file", () => {
  const result = read(fields());
  expect(result.problems).toEqual([]);
  expect(result.capability).toEqual({
    file: "docs/domains/knowledge/CAPABILITIES.md",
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
  });
});

test("decided-by lists the ADR numbers that decide a capability, and is optional", () => {
  const result = read(fields({ "decided-by": ["193", "190"] }));
  expect(result.problems).toEqual([]);
  expect(result.capability?.decidedBy).toEqual([193, 190]);
  expect(read(fields({ "decided-by": [] })).capability?.decidedBy).toEqual([]);
});

test("decided-by is a flow list of whole positive ADR numbers that exist", () => {
  expect(read(fields({ "decided-by": "193" })).problems).toEqual([
    expect.objectContaining({
      message: "decided-by is not a list of ADR numbers",
      fix: "list the ADR numbers that decide the capability, e.g. decided-by: [193]",
    }),
  ]);
  expect(read(fields({ "decided-by": ["0193"] })).problems).toEqual([
    expect.objectContaining({
      message: "decided-by is not a list of ADR numbers",
    }),
  ]);
  expect(read(fields({ "decided-by": ["999"] })).problems).toEqual([
    expect.objectContaining({
      message: "decided-by names ADR 999, which does not exist",
      fix: "name an ADR that exists under docs/decisions or docs/domains/<domain>/decisions, or remove it",
    }),
  ]);
  expect(read(fields({ "decided-by": ["999"] })).capability).toBeNull();
});

test("every rung of the ladder is accepted, and an off-ladder status is refused with the ladder", () => {
  for (const status of ["decided", "contract", "built", "proven", "live"]) {
    expect(read(fields({ status })).capability?.status).toBe(status);
  }
  const off = read(fields({ status: "shipped" }));
  expect(off.capability).toBeNull();
  expect(off.problems).toEqual([
    expect.objectContaining({
      message: "status shipped is not on the capability ladder",
      fix: "use one of decided, contract, built, proven, live",
    }),
  ]);
});

test("flag none is a reason, not a name, and a reason is required with it", () => {
  const result = read(
    fields({ flag: "none", "flag-reason": "no-behaviour-change" }),
  );
  expect(result.capability?.flag).toEqual({
    kind: "none",
    reason: "no-behaviour-change",
  });
  expect(read(fields({ flag: "none" })).problems).toEqual([
    expect.objectContaining({ message: "flag none has no flag-reason" }),
  ]);
});

test("a flag name must be lowercase dotted or dashed, and a reason beside it is refused", () => {
  expect(read(fields({ flag: "Kb_Health" })).problems).toEqual([
    expect.objectContaining({ message: "flag Kb_Health is not a flag name" }),
  ]);
  expect(read(fields({ "flag-reason": "why not" })).problems).toEqual([
    expect.objectContaining({
      message: "flag-reason explains flag none only",
    }),
  ]);
});

test("products is a non-empty list of names, and items are positive issue numbers", () => {
  expect(read(fields({ products: [] })).problems).toEqual([
    expect.objectContaining({
      message: "products is not a non-empty list of product slugs",
    }),
  ]);
  expect(read(fields({ items: ["0"] })).problems).toEqual([
    expect.objectContaining({
      message: "items is not a list of issue numbers",
    }),
  ]);
  expect(read(fields({ items: [] })).capability?.items).toEqual([]);
});

test("environments is a map from a lowercase name to non-empty evidence", () => {
  expect(read(fields({ environments: "local" })).problems).toEqual([
    expect.objectContaining({ message: "environments is not a map" }),
  ]);
  expect(
    read(fields({ environments: new Map([["Local", "x"]]) })).problems,
  ).toEqual([
    expect.objectContaining({
      message: "environments key Local is not an environment name",
    }),
  ]);
  expect(
    read(fields({ environments: new Map([["local", " "]]) })).problems,
  ).toEqual([
    expect.objectContaining({ message: "environments local has no evidence" }),
  ]);
});

test("a hyphenated environment name such as kore-vps is accepted beside local", () => {
  const result = read(
    fields({
      environments: new Map([
        ["local", "outcome 12"],
        ["kore-vps", "flag.activated 2026-11-29"],
      ]),
    }),
  );
  expect(result.problems).toEqual([]);
  expect(result.capability?.environments).toEqual(
    new Map([
      ["local", "outcome 12"],
      ["kore-vps", "flag.activated 2026-11-29"],
    ]),
  );
});

test("a missing field and an unknown key are each reported, and no record is built", () => {
  const map = fields();
  map.delete("title");
  map.set("colour", "red");
  const result = read(map);
  expect(result.capability).toBeNull();
  expect(result.problems).toEqual([
    expect.objectContaining({
      message: "capabilities entry has an unknown key colour",
    }),
    expect.objectContaining({ message: "capabilities entry has no title" }),
  ]);
});
