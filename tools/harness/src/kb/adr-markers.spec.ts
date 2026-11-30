// The bare ADR: NNNN code marker: adrMarkerFindings resolves its number through the ADR lookup and checks its anchor in that ADR.
// Docs: infra/plans/4-knowledge.md#step-3-knowledge-health-check
// ADR: 0193

import { beforeEach, expect, test, vi } from "vitest";
import {
  AdrDuplicateError,
  AdrHomeError,
  AdrNotFoundError,
} from "../adr/index.js";
import { adrMarkerFindings, type AdrPathOf } from "./adr-markers.js";
import {
  bareAdr,
  openTree,
  type BareAdr,
  type Tree,
  type TreeDeps,
} from "./findings.js";
import { finding } from "./markdown.js";

vi.mock("./findings.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./findings.js")>()),
  bareAdr: vi.fn(),
  openTree: vi.fn(),
}));

const CODE = "tools/kore/src/a.ts";
const SESSIONS = "docs/domains/identity/decisions/0155-sessions.md";
const anchorProblem = vi.fn<Tree["anchorProblem"]>();

/** The tree openTree opens here: the deps' files and reads, with anchorProblem as a mock (ADR 0098). */
function fakeTree(deps: TreeDeps): Tree {
  const files = [...deps.files()].sort();
  return {
    deps,
    files,
    tracked: new Set(files),
    exists: () => true,
    anchorProblem,
  };
}

/** bareAdr as a fake: the ADR label with a number value, and the anchor it carries. */
function fakeBareAdr(match: RegExpExecArray): BareAdr | null {
  const [, label = "", value = "", anchor] = match;
  return label === "ADR" && /^\d+$/.test(value)
    ? { number: value, anchor }
    : null;
}

/** adrMarkerFindings over a fake tree, with the ADR lookup as a mock (ADR 0098). */
function scanAdrs(docs: Record<string, string>, lookup: AdrPathOf) {
  return adrMarkerFindings(
    { files: () => Object.keys(docs), read: (path) => docs[path] ?? null },
    lookup,
  );
}

beforeEach(() => {
  vi.mocked(openTree).mockImplementation(fakeTree);
  vi.mocked(bareAdr).mockImplementation(fakeBareAdr);
  anchorProblem.mockReset().mockReturnValue(null);
});

test("a bare ADR number resolves through the lookup, and a resolved number with no anchor is no finding", async () => {
  const lookup = vi.fn<AdrPathOf>().mockResolvedValue(SESSIONS);
  const problems = await scanAdrs(
    { [SESSIONS]: "# ADR 0155", [CODE]: "// ADR: 0155\n" },
    lookup,
  );
  expect(lookup).toHaveBeenCalledWith("0155");
  expect(problems).toEqual([]);
  expect(anchorProblem).not.toHaveBeenCalled();
});

test("an ADR number that names no ADR is reported with the number and its fix", async () => {
  const lookup = vi
    .fn<AdrPathOf>()
    .mockRejectedValue(new AdrNotFoundError("9999"));
  expect(await scanAdrs({ [CODE]: "// ok\n// ADR: 9999\n" }, lookup)).toEqual([
    finding(
      CODE,
      2,
      "ADR: 9999 names no ADR in docs/decisions or docs/domains/*/decisions",
      "use the number of an ADR listed in docs/index.md, or remove the marker",
    ),
  ]);
});

test("an ADR number that names more than one file is reported with every path", async () => {
  const paths = ["docs/decisions/0155-a.md", SESSIONS];
  const lookup = vi
    .fn<AdrPathOf>()
    .mockRejectedValue(new AdrDuplicateError("0155", paths));
  expect(await scanAdrs({ [CODE]: "// ADR: 0155\n" }, lookup)).toEqual([
    finding(
      CODE,
      1,
      `ADR: 0155 is in more than one file: ${paths.join(", ")}`,
      "renumber one so each ADR number names one file",
    ),
  ]);
});

test("an ADR number whose file is not at its classified home is reported with the lookup's problem and its fix", async () => {
  const error = new AdrHomeError(
    "0155",
    `ADR 0155 is in docs/decisions/0155-sessions.md, but docs/decisions/classification.yaml gives it home identity, whose folder is docs/domains/identity/decisions`,
    "rerun harness adr move identity, which moves it there, then retry",
  );
  const lookup = vi.fn<AdrPathOf>().mockRejectedValue(error);
  expect(await scanAdrs({ [CODE]: "// ADR: 0155\n" }, lookup)).toEqual([
    finding(CODE, 1, error.problem, error.fix),
  ]);
});

test("an ADR number of more than four digits is refused without a lookup", async () => {
  const lookup = vi.fn<AdrPathOf>();
  expect(await scanAdrs({ [CODE]: "// ADR: 12345\n" }, lookup)).toEqual([
    finding(
      CODE,
      1,
      "ADR: 12345 is not an ADR number",
      "give its four digits, such as 0155",
    ),
  ]);
  expect(lookup).not.toHaveBeenCalled();
});

test("a #anchor on a bare ADR number is checked in the ADR it resolves to, and its problem is reported", async () => {
  const problem = finding(
    CODE,
    1,
    `ADR: anchor #no-such is not a heading in ${SESSIONS}`,
    "use one of its heading slugs, e.g. #adr-0155-sessions",
  );
  anchorProblem.mockReturnValue(problem);
  const lookup = vi.fn<AdrPathOf>().mockResolvedValue(SESSIONS);
  expect(await scanAdrs({ [CODE]: "// ADR: 0155#no-such\n" }, lookup)).toEqual([
    problem,
  ]);
  expect(anchorProblem).toHaveBeenCalledWith(
    CODE,
    1,
    "ADR: anchor",
    SESSIONS,
    "no-such",
  );
});

test("a lookup failure that is not an ADR error is not swallowed", async () => {
  const lookup = vi
    .fn<AdrPathOf>()
    .mockRejectedValue(new Error("EIO: input/output error"));
  await expect(scanAdrs({ [CODE]: "// ADR: 0155\n" }, lookup)).rejects.toThrow(
    "EIO",
  );
});

test("a path-form ADR marker is checked as a path, never looked up by number", async () => {
  const lookup = vi.fn<AdrPathOf>();
  await scanAdrs(
    {
      "docs/decisions/0001-a.md": "# ADR 0001",
      [CODE]: "// ADR: docs/decisions/0001-a.md\n",
    },
    lookup,
  );
  expect(lookup).not.toHaveBeenCalled();
});
