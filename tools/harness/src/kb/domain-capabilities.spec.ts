// One capability's map read into a record: readCapability hands the map to each field reader, assembles the record from what they return, and turns each reported problem into a finding at the capabilities line. The field readers are mocked, since domain-capability-fields.spec.ts tests each rule alone (ADR 0098); only the unknown-key check is readCapability's own.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { readCapability } from "./domain-capabilities.js";
import {
  decidedByOf,
  environmentsOf,
  flagOf,
  itemsOf,
  productsOf,
  statusOf,
  textOf,
  type Report,
} from "./domain-capability-fields.js";
import type { Flow } from "./flow-value.js";

vi.mock("./domain-capability-fields.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("./domain-capability-fields.js")>();
  return {
    CAPABILITY_STATUSES: actual.CAPABILITY_STATUSES,
    decidedByOf: vi.fn(),
    environmentsOf: vi.fn(),
    flagOf: vi.fn(),
    itemsOf: vi.fn(),
    productsOf: vi.fn(),
    statusOf: vi.fn(),
    textOf: vi.fn(),
  };
});
vi.mock("./markdown.js", () => ({
  finding: vi.fn(
    (file: string, line: number, message: string, fix: string) => ({
      file,
      line,
      message,
      fix,
    }),
  ),
}));

const FILE = "docs/domains/knowledge/CAPABILITIES.md";
const ENVIRONMENTS = new Map([["local", "outcome 12"]]);

/** A map with the given keys; the mocked readers decide every value, so only the keys matter here. */
const mapOf = (...keys: string[]): Map<string, Flow> =>
  new Map(keys.map((key) => [key, "x"]));

const read = (map: Map<string, Flow>) =>
  readCapability(FILE, "knowledge", 5, map);

beforeEach(() => {
  vi.mocked(textOf).mockImplementation((_map, key) =>
    key === "id" ? "kb-check" : "Knowledge health check",
  );
  vi.mocked(statusOf).mockReturnValue("built");
  vi.mocked(flagOf).mockReturnValue({ kind: "flag", name: "kb.health" });
  vi.mocked(productsOf).mockReturnValue(["kore-local"]);
  vi.mocked(itemsOf).mockReturnValue([2278]);
  vi.mocked(decidedByOf).mockReturnValue([193]);
  vi.mocked(environmentsOf).mockReturnValue(ENVIRONMENTS);
});

test("each field reader gets the map and one report, and the record is assembled from what they return, decided-by included", () => {
  const map = mapOf("id", "title", "decided-by");

  const result = read(map);

  expect(result).toEqual({
    capability: {
      file: FILE,
      domain: "knowledge",
      line: 5,
      id: "kb-check",
      title: "Knowledge health check",
      status: "built",
      flag: { kind: "flag", name: "kb.health" },
      products: ["kore-local"],
      items: [2278],
      decidedBy: [193],
      environments: ENVIRONMENTS,
    },
    problems: [],
  });
  const report = vi.mocked(statusOf).mock.calls.at(0)?.[1];
  expect(statusOf).toHaveBeenCalledWith(map, report);
  expect(textOf).toHaveBeenCalledWith(map, "id", report);
  expect(textOf).toHaveBeenCalledWith(map, "title", report);
  for (const reader of [
    flagOf,
    productsOf,
    itemsOf,
    decidedByOf,
    environmentsOf,
  ]) {
    expect(reader).toHaveBeenCalledWith(map, report);
  }
});

test("a problem decidedByOf reports becomes a finding at the capabilities line, named by the capability's id, and no record is built", () => {
  vi.mocked(decidedByOf).mockImplementation((_map, report: Report) => {
    report("decided-by is not a list of ADR numbers", "list the ADR numbers");
    return null;
  });

  expect(read(new Map([["id", "kb-check"]]))).toEqual({
    capability: null,
    problems: [
      {
        file: FILE,
        line: 5,
        message: "capability kb-check: decided-by is not a list of ADR numbers",
        fix: "list the ADR numbers",
      },
    ],
  });
});

test("a capability with no id, or a blank one, is named by a stand-in, since it has no name to give", () => {
  vi.mocked(decidedByOf).mockImplementation((_map, report: Report) => {
    report("decided-by is not a list of ADR numbers", "list the ADR numbers");
    return null;
  });

  expect(read(new Map()).problems.map((problem) => problem.message)).toEqual([
    "capability (no id): decided-by is not a list of ADR numbers",
  ]);
  expect(
    read(new Map([["id", " "]])).problems.map((problem) => problem.message),
  ).toEqual(["capability (no id): decided-by is not a list of ADR numbers"]);
});

test("a reader that reports a problem but returns a value still leaves the capability unbuilt", () => {
  vi.mocked(flagOf).mockImplementation((_map, report: Report) => {
    report("flag Kb_Health is not a flag name", "name the flag in lowercase");
    return { kind: "flag", name: "kb.health" };
  });

  const result = read(
    new Map<string, Flow>([
      ["id", "kb-check"],
      ["flag", "Kb_Health"],
    ]),
  );

  expect(result.capability).toBeNull();
  expect(result.problems.map((problem) => problem.message)).toEqual([
    "capability kb-check: flag Kb_Health is not a flag name",
  ]);
});

test("a reader that returns null leaves the capability unbuilt", () => {
  vi.mocked(itemsOf).mockReturnValue(null);
  expect(read(mapOf("items")).capability).toBeNull();
});

test("an unknown key is reported with every key a capability takes, before the field readers' problems, and no record is built", () => {
  vi.mocked(textOf).mockImplementation((_map, key, report: Report) => {
    if (key === "title") {
      report("title is missing", "add title:");
      return null;
    }
    return "kb-check";
  });

  const result = read(
    new Map<string, Flow>([
      ["id", "kb-check"],
      ["colour", "red"],
    ]),
  );

  expect(result.capability).toBeNull();
  expect(result.problems).toEqual([
    {
      file: FILE,
      line: 5,
      message: "capability kb-check: key colour is not a capability field",
      fix: "remove colour; a capability takes id, title, status, flag, flag-reason, products, items, decided-by, environments",
    },
    expect.objectContaining({
      message: "capability kb-check: title is missing",
    }),
  ]);
});

test("every key a capability takes, decided-by among them, is known", () => {
  const result = read(
    mapOf(
      "id",
      "title",
      "status",
      "flag",
      "flag-reason",
      "products",
      "items",
      "decided-by",
      "environments",
    ),
  );
  expect(result.problems).toEqual([]);
});
