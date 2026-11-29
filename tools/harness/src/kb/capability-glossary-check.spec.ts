// The capability and glossary check: every problem the parser found in a domain document is a finding, and a term one glossary defines twice is a finding at its second definition. A term two glossaries define is not one (ADR 0193). The check is pure over its input, so it needs no mocks (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { expect, test } from "vitest";
import { capabilityGlossaryCheck } from "./capability-glossary-check.js";
import type { DomainInput } from "./domain-checks.js";
import type { Glossary } from "./domain-glossaries.js";

const IMAGES = "docs/domains/images/GLOSSARY.md";
const APP_RELEASE = "docs/domains/app-release/GLOSSARY.md";
const CAPABILITIES = "docs/domains/images/CAPABILITIES.md";

const FIX_TERM =
  "keep one definition; a term with two meanings is listed as a pair in docs/domains/context-map.md";

/** A check input with the given parser problems and glossaries, and no tracked paths the check reads. */
const input = (
  problems: DomainInput["documents"]["problems"],
  glossaries: Glossary[],
): DomainInput => ({
  documents: { charters: [], capabilities: [], problems },
  files: [],
  glossaries,
});

test("every problem the parser found in a domain document is a finding, as the parser wrote it", () => {
  const problem = {
    file: CAPABILITIES,
    line: 6,
    message: "capability kb-check: flag is missing",
    fix: "add flag: to the capability; every capability carries each field the list names",
  };
  expect(capabilityGlossaryCheck(input([problem], []))).toEqual({
    findings: [problem],
    warnings: [],
    details: [],
  });
});

test("a term one glossary defines twice is a finding at its second definition, naming the first line", () => {
  const glossary: Glossary = {
    file: IMAGES,
    domain: "images",
    terms: [
      { term: "Candidate", line: 3 },
      { term: "Admission", line: 7 },
      { term: "Candidate", line: 12 },
    ],
  };
  expect(capabilityGlossaryCheck(input([], [glossary])).findings).toEqual([
    {
      file: IMAGES,
      line: 12,
      message:
        "term Candidate is defined twice in this glossary, first at line 3",
      fix: FIX_TERM,
    },
  ]);
});

test("the same term in two different domains' glossaries is not a finding: the pair is allowed", () => {
  const glossaries: Glossary[] = [
    {
      file: APP_RELEASE,
      domain: "app-release",
      terms: [{ term: "Candidate", line: 3 }],
    },
    { file: IMAGES, domain: "images", terms: [{ term: "Candidate", line: 3 }] },
  ];
  expect(capabilityGlossaryCheck(input([], glossaries))).toEqual({
    findings: [],
    warnings: [],
    details: [],
  });
});

test("a term repeats when it differs only in case or in the spaces between its words", () => {
  const glossary: Glossary = {
    file: IMAGES,
    domain: "images",
    terms: [
      { term: "Code domain", line: 3 },
      { term: "code  Domain", line: 9 },
    ],
  };
  expect(capabilityGlossaryCheck(input([], [glossary])).findings).toEqual([
    {
      file: IMAGES,
      line: 9,
      message:
        "term code  Domain is defined twice in this glossary, first at line 3",
      fix: FIX_TERM,
    },
  ]);
});

test("a term defined three times is reported at its second and its third definition, both naming the first line", () => {
  const glossary: Glossary = {
    file: IMAGES,
    domain: "images",
    terms: [
      { term: "Admission", line: 2 },
      { term: "Admission", line: 4 },
      { term: "Admission", line: 6 },
    ],
  };
  expect(
    capabilityGlossaryCheck(input([], [glossary])).findings.map((item) => [
      item.line,
      item.message,
    ]),
  ).toEqual([
    [4, "term Admission is defined twice in this glossary, first at line 2"],
    [6, "term Admission is defined twice in this glossary, first at line 2"],
  ]);
});

test("a glossary with each term defined once, and no parser problem, has no finding and no warning", () => {
  const glossary: Glossary = {
    file: IMAGES,
    domain: "images",
    terms: [
      { term: "Candidate", line: 3 },
      { term: "Admission", line: 7 },
    ],
  };
  expect(capabilityGlossaryCheck(input([], [glossary]))).toEqual({
    findings: [],
    warnings: [],
    details: [],
  });
});
