// The kb-check report: the warn and --strict exit codes, the skill audit, and the stale and flag warnings.
// Docs: infra/plans/4-knowledge.md#step-3-knowledge-health-check
// Plan: infra/plans/8-harness-measurement.md#step-2-skill-budget-audit

import { beforeEach, expect, test, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import { domainWarnings } from "./domain-checks.js";
import { adrMarkerFindings } from "./adr-markers.js";
import { decidedByFindings } from "./decided-by-check.js";
import { findings } from "./findings.js";
import { format, run, type KbDeps } from "./report.js";
import { staleDocuments } from "./stale.js";

vi.mock("./domain-checks.js", () => ({ domainWarnings: vi.fn() }));
vi.mock("./adr-markers.js", () => ({ adrMarkerFindings: vi.fn() }));
vi.mock("./decided-by-check.js", () => ({ decidedByFindings: vi.fn() }));
vi.mock("./findings.js", () => ({ findings: vi.fn() }));
vi.mock("./stale.js", () => ({ staleDocuments: vi.fn() }));

const broken = {
  file: "README.md",
  line: 3,
  message: "link target missing.md does not exist",
  fix: "point the link at an existing file or remove it",
};
const stale = {
  document: "infra/plans/1-a.md",
  verified: "2026-11-07",
  path: "skills/tdd/SKILL.md",
  date: "2026-11-12",
};
const AUDIT =
  "NAME   DESC  BODY  VERDICT\nbig      10    42  over-budget (body)\n";

/** run() with its log lines collected, so a test asserts the whole output. */
async function runWith(argv: string[], overrides: Partial<KbDeps> = {}) {
  const deps: KbDeps = {
    files: () => [],
    read: () => null,
    adrPath: () => Promise.resolve("docs/decisions/0001-a.md"),
    ...overrides,
  };
  const log = vi.fn<(line: string) => void>();
  const status = await run(argv, deps, log);
  return { status, lines: log.mock.calls.map(([line]) => line) };
}

beforeEach(() => {
  vi.mocked(findings).mockReturnValue([]);
  vi.mocked(adrMarkerFindings).mockResolvedValue([]);
  vi.mocked(decidedByFindings).mockResolvedValue([]);
  vi.mocked(domainWarnings).mockReturnValue({ warnings: [], details: [] });
  vi.mocked(staleDocuments).mockResolvedValue([]);
});

test("a finding prints as file:line: message; fix", () => {
  expect(format(broken)).toBe(
    "README.md:3: link target missing.md does not exist; point the link at an existing file or remove it",
  );
});

test("a clean tree prints only the clean line and exits 0 in both modes", async () => {
  for (const argv of [[], ["--strict"]]) {
    expect(await runWith(argv)).toEqual({
      status: 0,
      lines: ["kb-check: clean"],
    });
  }
});

test("warn mode prints each finding and a warn summary, and exits 0", async () => {
  vi.mocked(findings).mockReturnValue([broken]);
  expect(await runWith([])).toEqual({
    status: 0,
    lines: [
      format(broken),
      "kb-check: 1 finding (warn mode; --strict fails on them)",
    ],
  });
});

test("--strict exits 1 on findings, and the count is plural for more than one", async () => {
  vi.mocked(findings).mockReturnValue([broken, broken]);
  expect(await runWith(["--strict"])).toEqual({
    status: 1,
    lines: [format(broken), format(broken), "kb-check: 2 findings"],
  });
});

test("an ADR number finding prints with the others and fails --strict", async () => {
  const unknown = {
    file: "tools/kore/src/a.ts",
    line: 4,
    message:
      "ADR: 9999 names no ADR in docs/decisions or docs/domains/*/decisions",
    fix: "use the number of an ADR listed in docs/index.md, or remove the marker",
  };
  vi.mocked(findings).mockReturnValue([broken]);
  vi.mocked(adrMarkerFindings).mockResolvedValue([unknown]);
  expect(await runWith(["--strict"])).toEqual({
    status: 1,
    lines: [format(broken), format(unknown), "kb-check: 2 findings"],
  });
});

test("an ADR number is looked up through the run's adrPath", async () => {
  const adrPath = vi.fn(() => Promise.resolve("docs/decisions/0155-a.md"));
  await runWith([], { adrPath });
  const lookup = vi.mocked(adrMarkerFindings).mock.calls.at(0)?.[1];
  expect(await lookup?.("0155")).toBe("docs/decisions/0155-a.md");
  expect(adrPath).toHaveBeenCalledWith("0155");
});

test("a decided-by ADR that does not exist prints with the other findings and fails --strict", async () => {
  const missing = {
    file: "docs/domains/knowledge/CAPABILITIES.md",
    line: 6,
    message:
      "capability kb-check decided-by names ADR 999, which does not exist",
    fix: "name an ADR that exists under docs/decisions or docs/domains/<domain>/decisions, or remove it",
  };
  vi.mocked(findings).mockReturnValue([broken]);
  vi.mocked(decidedByFindings).mockResolvedValue([missing]);
  expect(await runWith(["--strict"])).toEqual({
    status: 1,
    lines: [format(broken), format(missing), "kb-check: 2 findings"],
  });
});

test("a decided-by ADR number is looked up through the run's adrPath", async () => {
  const adrPath = vi.fn(() => Promise.resolve("docs/decisions/0193-a.md"));
  await runWith([], { adrPath });
  const lookup = vi.mocked(decidedByFindings).mock.calls.at(0)?.[1];
  expect(await lookup?.("0193")).toBe("docs/decisions/0193-a.md");
  expect(adrPath).toHaveBeenCalledWith("0193");
});

test("repository problems are printed and counted with the findings", async () => {
  vi.mocked(findings).mockReturnValue([broken]);
  const { status, lines } = await runWith([], {
    repositoryProblems: () => Promise.resolve(["repo: broken"]),
  });
  expect(status).toBe(0);
  expect(lines).toEqual([
    format(broken),
    "repo: broken",
    "kb-check: 2 findings (warn mode; --strict fails on them)",
  ]);
});

test("a ranking problem is printed and counted with the findings, so --strict fails on it (#2613)", async () => {
  const unranked = {
    file: "docs/domains/host-node/CAPABILITIES.md",
    line: 5,
    message: "capability node-registry-ca-trust has no ranking entry",
    fix: "add its entry to docs/domains/ranking.yaml",
  };
  const rankingProblems = () => Promise.resolve([unranked]);
  expect(await runWith([], { rankingProblems })).toEqual({
    status: 0,
    lines: [
      format(unranked),
      "kb-check: 1 finding (warn mode; --strict fails on them)",
    ],
  });
  expect((await runWith(["--strict"], { rankingProblems })).status).toBe(1);
});

test("staleness is printed as a warning, never fails --strict, and suppresses the clean line", async () => {
  vi.mocked(staleDocuments).mockResolvedValue([stale]);
  for (const argv of [[], ["--strict"]]) {
    expect(await runWith(argv)).toEqual({
      status: 0,
      lines: [
        "stale: infra/plans/1-a.md was last verified 2026-11-07, but skills/tdd/SKILL.md changed 2026-11-12; re-read it and update last-verified",
        "kb-check: 1 stale document (warn only)",
      ],
    });
  }
});

test("two stale documents are counted in the plural", async () => {
  vi.mocked(staleDocuments).mockResolvedValue([stale, stale]);
  const { lines } = await runWith([]);
  expect(lines.at(-1)).toBe("kb-check: 2 stale documents (warn only)");
});

test("findings come first, then stale, flags, the summary and its staleness note", async () => {
  vi.mocked(findings).mockReturnValue([broken]);
  vi.mocked(staleDocuments).mockResolvedValue([stale]);
  const { lines } = await runWith([], {
    flagAudit: () => Promise.resolve(["flag x is on"]),
  });
  expect(lines).toEqual([
    format(broken),
    "stale: infra/plans/1-a.md was last verified 2026-11-07, but skills/tdd/SKILL.md changed 2026-11-12; re-read it and update last-verified",
    "flag: flag x is on",
    "kb-check: 1 finding (warn mode; --strict fails on them)",
    "kb-check: 1 stale document (warn only)",
    "kb-check: 1 flag audit warning (warn only)",
  ]);
});

test("a flag on without proof is a warning that never fails --strict", async () => {
  const flagAudit = () =>
    Promise.resolve(["flag audit could not run (spawn failed)"]);
  expect(await runWith(["--strict"], { flagAudit })).toEqual({
    status: 0,
    lines: [
      "flag: flag audit could not run (spawn failed)",
      "kb-check: 1 flag audit warning (warn only)",
    ],
  });
});

test("two flag warnings are counted in the plural", async () => {
  const flagAudit = () => Promise.resolve(["a", "b"]);
  const { lines } = await runWith([], { flagAudit });
  expect(lines.at(-1)).toBe("kb-check: 2 flag audit warnings (warn only)");
});

const unowned = {
  file: "docs/orphan.md",
  line: 1,
  message: "docs/orphan.md is owned by no charter",
  fix: "add a glob that matches it to owns:",
};
const unownedLine = `warning: ${format(unowned)}`;
const detail = {
  file: "docs/orphan.md",
  line: 1,
  message: "docs/orphan.md is owned by no charter",
  fix: "add a glob for it to a charter's owns:",
};
const detailLine = `warning: ${format(detail)}`;

test("a domain warning prints as a warning line, never fails --strict, and suppresses the clean line", async () => {
  vi.mocked(domainWarnings).mockReturnValue({
    warnings: [unowned],
    details: [detail],
  });
  for (const argv of [[], ["--strict"]]) {
    expect(await runWith(argv)).toEqual({
      status: 0,
      lines: [unownedLine, "kb-check: 1 domain warning (warn only)"],
    });
  }
});

test("--list-unowned prints each detail line after the warnings, and nothing else changes", async () => {
  const other = { ...detail, file: "docs/other.md" };
  vi.mocked(domainWarnings).mockReturnValue({
    warnings: [unowned],
    details: [detail, other],
  });
  expect(await runWith(["--list-unowned"])).toEqual({
    status: 0,
    lines: [
      unownedLine,
      detailLine,
      `warning: ${format(other)}`,
      "kb-check: 1 domain warning (warn only)",
    ],
  });
});

test("domain warnings are counted in the plural beside a finding, and the finding alone fails --strict", async () => {
  vi.mocked(findings).mockReturnValue([broken]);
  vi.mocked(domainWarnings).mockReturnValue({
    warnings: [unowned, unowned],
    details: [],
  });
  expect(await runWith(["--strict"])).toEqual({
    status: 1,
    lines: [
      format(broken),
      unownedLine,
      unownedLine,
      "kb-check: 1 finding",
      "kb-check: 2 domain warnings (warn only)",
    ],
  });
});

test("the skill audit's report is printed after kb-check's own output", async () => {
  const audit = () => Promise.resolve({ text: `${AUDIT}\n`, failing: false });
  expect(await runWith([], { audit })).toEqual({
    status: 0,
    lines: [
      "kb-check: clean",
      "skill audit:",
      "  NAME   DESC  BODY  VERDICT",
      "  big      10    42  over-budget (body)",
    ],
  });
});

test("a skill over budget only warns in warn mode, and fails --strict", async () => {
  const audit = () => Promise.resolve({ text: AUDIT, failing: true });
  const warn = await runWith([], { audit });
  expect(warn.status).toBe(0);
  expect(warn.lines.at(-1)).toBe(
    "kb-check: skill audit failed (warn mode; --strict fails on it)",
  );
  const strict = await runWith(["--strict"], { audit });
  expect(strict.status).toBe(1);
  expect(strict.lines.at(-1)).toBe("kb-check: skill audit failed");
});

test("a passing skill audit keeps the findings' own exit code", async () => {
  vi.mocked(findings).mockReturnValue([broken]);
  const audit = () => Promise.resolve({ text: AUDIT, failing: false });
  expect((await runWith([], { audit })).status).toBe(0);
  expect((await runWith(["--strict"], { audit })).status).toBe(1);
});

test("an audit that cannot run is noted, fails --strict (fail closed), and only warns otherwise", async () => {
  const audit = () => Promise.reject(new CommandError("spawn failed"));
  expect(await runWith([], { audit })).toEqual({
    status: 0,
    lines: [
      "kb-check: clean",
      "skill audit: not run (spawn failed); run `node skills/bin/harness.mjs skill audit` to see the cause",
      "kb-check: skill audit failed (warn mode; --strict fails on it)",
    ],
  });
  expect((await runWith(["--strict"], { audit })).status).toBe(1);
});

test("an audit error that is not a command failure is rethrown, not reported", async () => {
  const audit = () => Promise.reject(new TypeError("bug"));
  await expect(runWith([], { audit })).rejects.toThrow("bug");
});
