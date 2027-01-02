import { beforeEach, expect, test, vi } from "vitest";
import { CommandError } from "../runtime/index.js";
import { adrMarkerFindings } from "./adr-markers.js";
import { domainWarnings } from "./domain-checks.js";
import { decidedByFindings } from "./decided-by-check.js";
import { findings } from "./findings.js";
import { run, type KbDeps } from "./report.js";
import { staleDocuments } from "./stale.js";

vi.mock("./adr-markers.js", () => ({ adrMarkerFindings: vi.fn() }));
vi.mock("./decided-by-check.js", () => ({ decidedByFindings: vi.fn() }));
vi.mock("./domain-checks.js", () => ({ domainWarnings: vi.fn() }));
vi.mock("./findings.js", () => ({ findings: vi.fn() }));
vi.mock("./stale.js", () => ({ staleDocuments: vi.fn() }));

const CLI = "docs/domains/cli/README.md";
const IDENTITY = "docs/domains/identity/README.md";
const FIX = "point the link at an existing file or remove it";
const CLI_FINDING = {
  file: CLI,
  line: 1,
  message: "link target docs/domains/cli/gone.md does not exist",
  fix: FIX,
};
const IDENTITY_FINDING = {
  file: IDENTITY,
  line: 1,
  message: "link target docs/domains/identity/gone.md does not exist",
  fix: FIX,
};

const deps: KbDeps = {
  files: () => [CLI, IDENTITY],
  read: () => null,
  adrPath: () => Promise.resolve("docs/decisions/0001-a.md"),
};

async function runLines(argv: string[]) {
  const lines: string[] = [];
  const status = await run(argv, deps, (line) => lines.push(line));
  return { status, lines };
}

beforeEach(() => {
  vi.mocked(findings).mockReturnValue([CLI_FINDING, IDENTITY_FINDING]);
  vi.mocked(adrMarkerFindings).mockResolvedValue([]);
  vi.mocked(decidedByFindings).mockResolvedValue([]);
  vi.mocked(domainWarnings).mockReturnValue({ warnings: [], details: [] });
  vi.mocked(staleDocuments).mockResolvedValue([]);
});

test("--domain prints only the finding in that domain, and counts only it", async () => {
  expect(await runLines(["--domain", "cli"])).toEqual({
    status: 0,
    lines: [
      `${CLI}:1: ${CLI_FINDING.message}; ${FIX}`,
      "kb-check: 1 finding (warn mode; --strict fails on them)",
    ],
  });
});

test("without --domain both findings print and count", async () => {
  expect(await runLines([])).toEqual({
    status: 0,
    lines: [
      `${CLI}:1: ${CLI_FINDING.message}; ${FIX}`,
      `${IDENTITY}:1: ${IDENTITY_FINDING.message}; ${FIX}`,
      "kb-check: 2 findings (warn mode; --strict fails on them)",
    ],
  });
});

test("--domain with a name that has no folder is refused before any line prints", async () => {
  const lines: string[] = [];
  const attempt = run(["--strict", "--domain", "clii"], deps, (line) =>
    lines.push(line),
  );

  await expect(attempt).rejects.toThrow(CommandError);
  await expect(attempt).rejects.toThrow(
    "No domain named `clii`. Name a folder under docs/domains, such as `cli`, `identity`.",
  );
  expect(lines).toEqual([]);
});
