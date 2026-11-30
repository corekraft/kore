// ADR: 0193 (the classification list)
import { expect, test } from "vitest";
import { adrHomes } from "./adr-classification.js";

test("reads each ADR number's home from a flow map that ends its entries with trailing commas", () => {
  const text = [
    "{",
    '  "0001":',
    "    {",
    '      "home": "cli",',
    '      "why": "The CLI.",',
    "    },",
    '  "0002": { "home": "platform", "why": "Root.", },',
    "}",
    "",
  ].join("\n");
  expect([...adrHomes(text)]).toStrictEqual([
    ["0001", "cli"],
    ["0002", "platform"],
  ]);
});

test("a comma inside a string is kept, so a why that ends in a comma does not break the read", () => {
  const text =
    '{ "0003": { "home": "policy", "why": "Keeps a list, ]} and a comma, }" } }';
  expect([...adrHomes(text)]).toStrictEqual([["0003", "policy"]]);
});

test("text that is not JSON-compatible YAML is refused, naming the file and the format rule", () => {
  expect(() => adrHomes('{ "0001": { "home": cli } }')).toThrow(
    /^docs\/decisions\/classification\.yaml is not JSON-compatible YAML \(.+\); write it as one flow map, such as \{ "0001": \{ "home": "cli", "why": "\.\.\." \} \}$/,
  );
});

test("an entry with no home is refused, naming its ADR number", () => {
  expect(() => adrHomes('{ "0004": { "why": "No home." } }')).toThrow(
    'docs/decisions/classification.yaml: ADR 0004 has no home; give it { "home": "<domain slug or platform>", "why": "<one line>" }',
  );
});

test("a list that is not one map from ADR number to entry is refused", () => {
  expect(() => adrHomes('["0001"]')).toThrow(
    'docs/decisions/classification.yaml must be one map from ADR number to entry, such as { "0001": { "home": "cli", "why": "..." } }',
  );
});
