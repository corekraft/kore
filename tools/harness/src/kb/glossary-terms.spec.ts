// The term reader of a domain glossary: each `**Term**:` line at the start of a line defines one term, with its line. The reader is pure, so it needs no mocks (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { expect, test } from "vitest";
import { termsOf } from "./glossary-terms.js";

test("each bold term that starts a line and ends with a colon is a definition, with the line it starts on", () => {
  const markdown = [
    "# Images",
    "",
    "**Signed candidate**:",
    "An image whose digest a signer has attested.",
    "_Avoid_: Build, artifact",
    "",
    "**Admission**:",
    "The gate that lets a digest run.",
  ].join("\n");
  expect(termsOf(markdown)).toEqual([
    { term: "Signed candidate", line: 3 },
    { term: "Admission", line: 7 },
  ]);
});

test("a bold phrase that is not at the start of a line, or has no colon after it, is not a definition", () => {
  const markdown = [
    "The **Signed candidate**: is named in prose.",
    "**Admission** is bold but has no colon after it.",
    "  **Indented**: an indented bold phrase is not a definition.",
  ].join("\n");
  expect(termsOf(markdown)).toEqual([]);
});

test("a term keeps its spelling and is trimmed of the spaces around it", () => {
  expect(termsOf("**  Code domain  **:\nA group of code units.")).toEqual([
    { term: "Code domain", line: 1 },
  ]);
});

test("a glossary with no definitions has no terms", () => {
  expect(termsOf("# Images\n\nNo terms yet.\n")).toEqual([]);
});
