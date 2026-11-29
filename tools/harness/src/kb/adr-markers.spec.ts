// The bare ADR: NNNN code marker: findings() leaves it, adrMarkerFindings() resolves it through the ADR lookup.
// Docs: infra/plans/4-knowledge.md#step-3-knowledge-health-check
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import { AdrDuplicateError, AdrNotFoundError } from "../adr/index.js";
import { adrMarkerFindings, type AdrPathOf } from "./adr-markers.js";
import { findings } from "./findings.js";
import { PROBLEM } from "./kb-support.js";
import {
  anchors,
  finding,
  isExternal,
  proseLines,
  resolve,
} from "./markdown.js";

vi.mock("./document-checks.js", () => ({ checkFrontmatter: vi.fn(() => []) }));
vi.mock("../flow/index.js", () => ({
  flowMetricNames: vi.fn(() => ["friction.total"]),
}));
vi.mock("./command-checks.js", () => ({ commandFindings: vi.fn(() => []) }));
vi.mock("./idea-checks.js", () => ({
  checkIdea: vi.fn(() => []),
  ideaNumbers: vi.fn(() => ({ ideas: new Map(), problems: [] })),
}));
vi.mock("./markdown.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./markdown.js")>()),
  anchors: vi.fn(),
  finding: vi.fn(),
  isExternal: vi.fn(),
  proseLines: vi.fn(),
  resolve: vi.fn(),
}));

const CODE = "tools/kore/src/a.ts";
const SESSIONS = "docs/domains/identity/decisions/0155-sessions.md";
const calls = () => vi.mocked(finding).mock.calls;

/** findings() over a fake tree; the index is present so only marker problems can appear. */
function scan(docs: Record<string, string>) {
  return findings({
    files: () => Object.keys(docs),
    read: (path) => docs[path] ?? null,
  });
}

/** adrMarkerFindings over a fake tree, with the ADR lookup as a mock (ADR 0098). */
function scanAdrs(docs: Record<string, string>, adrPath: AdrPathOf) {
  return adrMarkerFindings(
    { files: () => Object.keys(docs), read: (path) => docs[path] ?? null },
    adrPath,
  );
}

beforeEach(() => {
  vi.mocked(finding).mockReturnValue(PROBLEM);
  vi.mocked(proseLines).mockReturnValue([]);
  vi.mocked(isExternal).mockReturnValue(false);
  vi.mocked(resolve).mockImplementation((_from, target) => target);
  vi.mocked(anchors).mockReturnValue([]);
});

test("findings() leaves a bare ADR number to adrMarkerFindings, so it is no path problem", () => {
  scan({ "docs/index.md": "", [CODE]: "// ADR: 0155" });
  expect(calls().filter(([file]) => file === CODE)).toEqual([]);
});

test("Docs: and Plan: markers keep path semantics even when they hold a number", () => {
  scan({ "docs/index.md": "", [CODE]: "// Docs: 0155" });
  expect(calls()).toContainEqual([
    CODE,
    1,
    "Docs: path 0155 does not exist",
    "use a path from the repository root",
  ]);
});

test("a bare ADR number resolves through the lookup in either folder, and a resolved number is no finding", async () => {
  const adrPath = vi.fn<AdrPathOf>().mockResolvedValue(SESSIONS);
  const problems = await scanAdrs(
    { [SESSIONS]: "# ADR 0155", [CODE]: "// ADR: 0155\n" },
    adrPath,
  );
  expect(adrPath).toHaveBeenCalledWith("0155");
  expect(problems).toEqual([]);
  expect(finding).not.toHaveBeenCalled();
});

test("an ADR number that names no ADR is reported with the number and its fix", async () => {
  const adrPath = vi
    .fn<AdrPathOf>()
    .mockRejectedValue(new AdrNotFoundError("9999"));
  await scanAdrs({ [CODE]: "// ok\n// ADR: 9999\n" }, adrPath);
  expect(calls()).toContainEqual([
    CODE,
    2,
    "ADR: 9999 names no ADR in docs/decisions or docs/domains/*/decisions",
    "use the number of an ADR listed in docs/index.md, or remove the marker",
  ]);
});

test("an ADR number that names more than one file is reported with every path", async () => {
  const paths = ["docs/decisions/0155-a.md", SESSIONS];
  const adrPath = vi
    .fn<AdrPathOf>()
    .mockRejectedValue(new AdrDuplicateError("0155", paths));
  await scanAdrs({ [CODE]: "// ADR: 0155\n" }, adrPath);
  expect(calls()).toContainEqual([
    CODE,
    1,
    `ADR: 0155 is in more than one file: ${paths.join(", ")}`,
    "renumber one so each ADR number names one file",
  ]);
});

test("an ADR number of more than four digits is refused without a lookup", async () => {
  const adrPath = vi.fn<AdrPathOf>();
  await scanAdrs({ [CODE]: "// ADR: 12345\n" }, adrPath);
  expect(adrPath).not.toHaveBeenCalled();
  expect(calls()).toContainEqual([
    CODE,
    1,
    "ADR: 12345 is not an ADR number",
    "give its four digits, such as 0155",
  ]);
});

test("an anchor on a bare ADR number is checked against the ADR it resolves to", async () => {
  vi.mocked(anchors).mockReturnValue(["adr-0155-sessions"]);
  const adrPath = vi.fn<AdrPathOf>().mockResolvedValue(SESSIONS);
  await scanAdrs(
    { [SESSIONS]: "# ADR 0155", [CODE]: "// ADR: 0155#no-such\n" },
    adrPath,
  );
  expect(calls()).toContainEqual([
    CODE,
    1,
    `ADR: anchor #no-such is not a heading in ${SESSIONS}`,
    "use one of its heading slugs, e.g. #adr-0155-sessions",
  ]);
});

test("a lookup failure that is not an ADR error is not swallowed", async () => {
  const adrPath = vi
    .fn<AdrPathOf>()
    .mockRejectedValue(new Error("EIO: input/output error"));
  await expect(scanAdrs({ [CODE]: "// ADR: 0155\n" }, adrPath)).rejects.toThrow(
    "EIO",
  );
});

test("a path-form ADR marker is checked as a path, never looked up by number", async () => {
  const adrPath = vi.fn<AdrPathOf>();
  await scanAdrs(
    {
      "docs/decisions/0001-a.md": "# ADR 0001",
      [CODE]: "// ADR: docs/decisions/0001-a.md\n",
    },
    adrPath,
  );
  expect(adrPath).not.toHaveBeenCalled();
});
