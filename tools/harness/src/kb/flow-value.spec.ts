// The flow parser's own guarantees: lists and maps, quoting, trailing commas, and what it refuses.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { expect, test } from "vitest";
import { FlowError, parseFlow } from "./flow-value.js";

test("a bare or quoted scalar list reads as its items in order", () => {
  expect(parseFlow(`["a/**", 'b.md', bare/path.md]`)).toEqual([
    "a/**",
    "b.md",
    "bare/path.md",
  ]);
});

test("a trailing comma after the last item is allowed in a list and in a map", () => {
  expect(parseFlow(`["a", "b",]`)).toEqual(["a", "b"]);
  expect(parseFlow(`{ local: "x", }`)).toEqual(new Map([["local", "x"]]));
});

test("a double comma between two items is refused, and a single trailing comma is not", () => {
  expect(parseFlow(`["a/**", 'b.md',]`)).toEqual(["a/**", "b.md"]);
  expect(() => parseFlow(`["a/**",, "b.md"]`)).toThrow("expected a value");
});

test("an empty list and an empty map parse, a lone comma does not", () => {
  expect(parseFlow("[]")).toEqual([]);
  expect(parseFlow("{}")).toEqual(new Map());
  expect(() => parseFlow("[,]")).toThrow(FlowError);
});

test("a map may nest a list and a map, and keeps each key's value", () => {
  const value = parseFlow(`{ products: [kore-local,], env: { local: "x" } }`);
  expect(value).toEqual(
    new Map<string, unknown>([
      ["products", ["kore-local"]],
      ["env", new Map([["local", "x"]])],
    ]),
  );
});

test("a double-quoted value takes JSON's escapes, and a single-quoted one doubles its quote", () => {
  expect(parseFlow(`["a\\"b", 'it''s']`)).toEqual(['a"b', "it's"]);
});

test("a double-quoted value with an escape JSON does not know is refused", () => {
  expect(() => parseFlow(`["a\\q"]`)).toThrow("invalid double-quoted string");
});

test("a list or a map left open is refused as not closed", () => {
  expect(() => parseFlow(`["a", "b"`)).toThrow("the list is not closed");
  expect(() => parseFlow(`{ a: b`)).toThrow("the map is not closed");
});

test("a map key given twice is refused, naming the key", () => {
  expect(() => parseFlow(`{ a: b, a: c }`)).toThrow("key a appears twice");
});

test("text after the value is refused, and a key with no colon is refused", () => {
  expect(() => parseFlow(`["a"] trailing`)).toThrow("unexpected");
  expect(() => parseFlow(`{ a }`)).toThrow("expected : after a");
});

test("a bare scalar may not contain a colon, so an unquoted colon is refused", () => {
  expect(() => parseFlow(`[a:b]`)).toThrow(FlowError);
});
