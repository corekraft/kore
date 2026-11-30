// The status of each ADR a capability lists in decided-by, which the status run resolves itself through the ADR lookup now that the kb parser reads only the numbers. The lookup is mocked; only the ADR error classes are real (ADR 0098, ADR 0193, #2281).
// ADR: 0193

import { beforeEach, expect, test, vi } from "vitest";
import {
  AdrDuplicateError,
  AdrHomeError,
  AdrNotFoundError,
  adrPathByNumber,
} from "../adr/index.js";
import type { Capability } from "../kb/index.js";
import { decidedByStatuses, type AdrDeps } from "./adr-statuses.js";

vi.mock("../adr/index.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../adr/index.js")>();
  return {
    AdrHomeError: actual.AdrHomeError,
    AdrNotFoundError: actual.AdrNotFoundError,
    AdrDuplicateError: actual.AdrDuplicateError,
    adrPathByNumber: vi.fn(),
  };
});

const FILE = "docs/domains/knowledge/CAPABILITIES.md";
const ACCEPTED = "docs/decisions/0193-a.md";
const SUPERSEDED = "docs/domains/knowledge/decisions/0190-b.md";

const capability = (decidedBy: number[], id = "kb-check"): Capability => ({
  file: FILE,
  domain: "knowledge",
  line: 6,
  id,
  title: id,
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [],
  decidedBy,
  environments: new Map(),
});

const TEXTS: Record<string, string> = {
  [ACCEPTED]:
    "---\nstatus: accepted\nsummary: a\ndate: 2026-11-28\n---\n\n# ADR 0193\n",
  [SUPERSEDED]:
    "---\nsummary: b\nstatus: superseded\ndate: 2026-11-20\n---\n\n# ADR 0190\n",
  "docs/decisions/0007-no-front-matter.md": "# ADR 0007\n",
  "docs/decisions/0006-bad-date.md":
    "---\nstatus: accepted\nsummary: c\ndate: someday\n---\n\n# ADR 0006\n",
};

const deps: AdrDeps = {
  fs: {
    exists: vi.fn(),
    isDirectory: vi.fn(),
    readFile: vi.fn(),
    readdir: vi.fn(),
  },
  root: "/repo",
  read: (path) => TEXTS[path] ?? null,
};

/** The lookup's answer for each number: a path, or an error to reject with. */
function lookupAnswers(answers: Record<number, string | Error>) {
  vi.mocked(adrPathByNumber).mockImplementation((_fs, _root, number) => {
    const answer = answers[Number(number)];
    return answer instanceof Error
      ? Promise.reject(answer)
      : Promise.resolve(answer ?? "");
  });
}

beforeEach(() => {
  vi.mocked(adrPathByNumber).mockReset();
});

test("each listed ADR is resolved in either decision folder and keyed by number with its front matter status", async () => {
  lookupAnswers({ 193: ACCEPTED, 190: SUPERSEDED });

  const result = await decidedByStatuses([capability([193, 190])], deps);

  expect(result).toEqual({
    statuses: new Map([
      [193, "accepted"],
      [190, "superseded"],
    ]),
    dates: new Map([
      [193, new Date("2026-11-28T00:00:00Z")],
      [190, new Date("2026-11-20T00:00:00Z")],
    ]),
    problems: [],
  });
  expect(adrPathByNumber).toHaveBeenCalledWith(deps.fs, "/repo", 193);
  expect(adrPathByNumber).toHaveBeenCalledWith(deps.fs, "/repo", 190);
});

test("an accepted ADR whose front matter date is not a calendar date has a status and no date", async () => {
  lookupAnswers({ 6: "docs/decisions/0006-bad-date.md" });

  const result = await decidedByStatuses([capability([6])], deps);

  expect(result).toEqual({
    statuses: new Map([[6, "accepted"]]),
    dates: new Map(),
    problems: [],
  });
});

test("a number two capabilities list is looked up once, and a capability with none looks nothing up", async () => {
  lookupAnswers({ 193: ACCEPTED });

  await decidedByStatuses(
    [capability([193]), capability([], "kb-none"), capability([193], "b")],
    deps,
  );

  expect(adrPathByNumber).toHaveBeenCalledTimes(1);
});

test("an ADR with no status in its front matter, or no text, has no status, so it never counts as accepted", async () => {
  lookupAnswers({ 7: "docs/decisions/0007-no-front-matter.md", 8: "gone.md" });

  const result = await decidedByStatuses([capability([7, 8])], deps);

  expect(result).toEqual({
    statuses: new Map(),
    dates: new Map(),
    problems: [],
  });
});

test("a number no ADR carries, or two files carry, is a problem at the capability's line that names it", async () => {
  lookupAnswers({
    999: new AdrNotFoundError("0999"),
    193: new AdrDuplicateError("0193", [ACCEPTED, SUPERSEDED]),
  });

  const result = await decidedByStatuses([capability([999, 193])], deps);

  expect(result.statuses).toEqual(new Map());
  expect(result.problems).toEqual([
    {
      file: FILE,
      line: 6,
      message:
        "capability kb-check decided-by names ADR 999, which does not exist",
      fix: "name an ADR that exists under docs/decisions or docs/domains/<domain>/decisions, or remove it",
    },
    {
      file: FILE,
      line: 6,
      message: `capability kb-check decided-by names ADR 193, which is in more than one file: ${ACCEPTED}, ${SUPERSEDED}`,
      fix: "renumber one so each ADR number names one file",
    },
  ]);
});

test("a number whose ADR is not at its classified home is a problem at the capability's line, with the lookup's problem and fix", async () => {
  const error = new AdrHomeError(
    "0193",
    `ADR 0193 is in ${ACCEPTED}, but docs/decisions/classification.yaml gives it home knowledge, whose folder is docs/domains/knowledge/decisions`,
    "rerun harness adr move knowledge, which moves it there, then retry",
  );
  lookupAnswers({ 193: error });

  const result = await decidedByStatuses([capability([193])], deps);

  expect(result.statuses).toEqual(new Map());
  expect(result.problems).toEqual([
    {
      file: FILE,
      line: 6,
      message: `capability kb-check decided-by: ${error.problem}`,
      fix: error.fix,
    },
  ]);
});

test("a number longer than four digits is a problem and is never looked up", async () => {
  const result = await decidedByStatuses([capability([12345])], deps);

  expect(result.problems).toEqual([
    expect.objectContaining({
      message:
        "capability kb-check decided-by names 12345, which is not an ADR number",
    }),
  ]);
  expect(adrPathByNumber).not.toHaveBeenCalled();
});

test("a lookup failure that is not an ADR error propagates", async () => {
  const broken = new Error("EACCES");
  lookupAnswers({ 193: broken });

  await expect(decidedByStatuses([capability([193])], deps)).rejects.toBe(
    broken,
  );
});
