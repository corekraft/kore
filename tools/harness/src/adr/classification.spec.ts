// The classification list: its one documented shape, read entry by entry, and the ADR numbers it leaves out.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { FlowError, parseFlow, type Flow } from "../kb/index.js";
import { AdrError } from "./adr.js";
import {
  CLASSIFICATION,
  ClassificationError,
  PLATFORM,
  parseClassification,
  unclassifiedNumbers,
  type Classified,
} from "./classification.js";

vi.mock("../kb/index.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../kb/index.js")>()),
  parseFlow: vi.fn(),
}));

beforeEach(() => {
  vi.clearAllMocks();
});

const TEXT = "the list text";

/** One entry's value: a map with its home and the reason. */
const home = (slug: string, why: string): Flow =>
  new Map<string, Flow>([
    ["home", slug],
    ["why", why],
  ]);

/** Make parseFlow return a top-level map of the given entries. */
function listOf(entries: [string, Flow][]): void {
  vi.mocked(parseFlow).mockReturnValueOnce(new Map(entries));
}

/** The message parseClassification throws for the parsed value, or null when it parses. */
function refusal(): string | null {
  try {
    parseClassification(TEXT);
    return null;
  } catch (error) {
    if (!(error instanceof ClassificationError)) {
      throw error;
    }
    return error.message;
  }
}

test("the list lives beside the ADRs, and platform names the root", () => {
  expect(CLASSIFICATION).toBe("docs/decisions/classification.yaml");
  expect(PLATFORM).toBe("platform");
});

test("each entry is read as its number, its home and the reason, in list order", () => {
  listOf([
    ["0001", home("cli", "the kore CLI itself")],
    ["0193", home("platform", "the domain layout of the whole repository")],
  ]);

  expect(parseClassification(TEXT)).toEqual([
    { number: "0001", home: "cli", why: "the kore CLI itself" },
    {
      number: "0193",
      home: "platform",
      why: "the domain layout of the whole repository",
    },
  ]);
  expect(parseFlow).toHaveBeenCalledWith(TEXT);
});

test("a list that is not a well-formed flow value is refused with the parser's reason", () => {
  vi.mocked(parseFlow).mockImplementationOnce(() => {
    throw new FlowError("the map is not closed");
  });

  expect(refusal()).toBe(
    "docs/decisions/classification.yaml is not a JSON-compatible YAML flow map: the map is not closed; fix the syntax, then retry.",
  );
});

test("an error that is not a flow error is not swallowed", () => {
  const broken = new TypeError("boom");
  vi.mocked(parseFlow).mockImplementationOnce(() => {
    throw broken;
  });

  expect(() => parseClassification(TEXT)).toThrow(broken);
});

test("a list whose top level is not a map is refused", () => {
  vi.mocked(parseFlow).mockReturnValueOnce(["0001"]);

  expect(refusal()).toBe(
    'docs/decisions/classification.yaml must be one map from ADR number to entry, such as { "0001": { "home": "cli", "why": "..." } }.',
  );
});

test("a key that is not a four-digit ADR number is refused", () => {
  listOf([["1", home("cli", "short")]]);

  expect(refusal()).toBe(
    'docs/decisions/classification.yaml: key "1" is not a four-digit ADR number; write it as in the ADR file name, such as "0001".',
  );
});

test("numbers out of ascending order are refused, so a repeated number cannot hide", () => {
  listOf([
    ["0002", home("cli", "second")],
    ["0001", home("cli", "first")],
  ]);

  expect(refusal()).toBe(
    "docs/decisions/classification.yaml: ADR 0001 comes after ADR 0002; list each number once, in ascending order.",
  );
});

test("an entry that is not a map of home and why is refused", () => {
  listOf([["0001", "cli"]]);

  expect(refusal()).toBe(
    'docs/decisions/classification.yaml: ADR 0001 must map to { "home": "<domain slug or platform>", "why": "<one line>" }.',
  );
});

test("an entry with a key besides home and why is refused", () => {
  listOf([
    [
      "0001",
      new Map<string, Flow>([
        ["home", "cli"],
        ["why", "the CLI"],
        ["domain", "cli"],
      ]),
    ],
  ]);

  expect(refusal()).toBe(
    'docs/decisions/classification.yaml: ADR 0001 must map to { "home": "<domain slug or platform>", "why": "<one line>" }.',
  );
});

test("a home that is not a slug is refused", () => {
  listOf([["0001", home("Kore CLI", "the CLI")]]);

  expect(refusal()).toBe(
    'docs/decisions/classification.yaml: ADR 0001 has home "Kore CLI"; use a domain slug from docs/domains/context-map.md or platform.',
  );
});

test("an empty reason is refused", () => {
  listOf([["0001", home("cli", "  ")]]);

  expect(refusal()).toBe(
    "docs/decisions/classification.yaml: ADR 0001 gives no why; say in one line why the ADR belongs to its home.",
  );
});

test("a refusal is an ADR error, so the adr commands report it like the others", () => {
  listOf([["1", home("cli", "short")]]);

  expect(() => parseClassification(TEXT)).toThrow(AdrError);
});

const CLASSIFIED: Classified[] = [
  { number: "0001", home: "cli", why: "a" },
  { number: "0003", home: "platform", why: "b" },
];

test("the ADR numbers the list leaves out are returned in ascending order", () => {
  expect(
    unclassifiedNumbers(CLASSIFIED, ["0004", "0003", "0002", "0001"]),
  ).toEqual(["0002", "0004"]);
});

test("a list that covers every ADR leaves nothing out, whatever else it names", () => {
  expect(unclassifiedNumbers(CLASSIFIED, ["0001"])).toEqual([]);
});
