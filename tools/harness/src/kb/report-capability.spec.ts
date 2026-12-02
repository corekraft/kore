import { beforeEach, expect, test, vi } from "vitest";
import { adrMarkerFindings } from "./adr-markers.js";
import { decidedByFindings } from "./decided-by-check.js";
import { domainWarnings } from "./domain-checks.js";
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
const capability = {
  file: "docs/domains/knowledge/CAPABILITIES.md",
  line: 6,
  message: "capability kb-check is marked built but its evidence gives proven",
  fix: "run node skills/bin/harness.mjs capability status --write to rewrite it",
};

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
  vi.clearAllMocks();
  vi.mocked(findings).mockReturnValue([]);
  vi.mocked(adrMarkerFindings).mockResolvedValue([]);
  vi.mocked(decidedByFindings).mockResolvedValue([]);
  vi.mocked(domainWarnings).mockReturnValue({ warnings: [], details: [] });
  vi.mocked(staleDocuments).mockResolvedValue([]);
});

test("a capability finding fails --strict, its failure line counts as a finding, and its warning never fails (#2282)", async () => {
  const warning = {
    ...capability,
    line: 9,
    message: "capability kb-docs is marked live but its evidence gives proven",
  };
  const capabilityProblems = () =>
    Promise.resolve({
      findings: [capability],
      lines: [
        "capability status could not read its evidence: gh issue view 12 failed",
      ],
      warnings: [warning],
    });
  const { lines, status } = await runWith([], { capabilityProblems });
  expect(lines).toEqual([
    format(capability),
    "capability status could not read its evidence: gh issue view 12 failed",
    `warning: ${format(warning)}`,
    "kb-check: 2 findings (warn mode; --strict fails on them)",
  ]);
  expect(status).toBe(0);
  expect((await runWith(["--strict"], { capabilityProblems })).status).toBe(1);
});

test("a problem both the knowledge checks and the capability check report prints once", async () => {
  vi.mocked(findings).mockReturnValue([broken]);
  const { lines } = await runWith([], {
    capabilityProblems: () =>
      Promise.resolve({ findings: [broken], lines: [], warnings: [] }),
  });
  expect(lines.filter((line) => line === format(broken))).toHaveLength(1);
});
