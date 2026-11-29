// The status run's refusals: a problem in a CAPABILITIES file, a decided-by ADR that names no single ADR, a capability with no decided evidence, and a status that cannot be rewritten refuse with exit 1 and write nothing; a charter problem does not refuse (ADR 0098, #2281). Every step it runs is mocked, so this spec tests only the run's own choices.
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, describe, expect, it, vi } from "vitest";
import { gatherFacts } from "./gather.js";
import { capabilityStatus } from "./command.js";
import {
  FACTS,
  FILE,
  OTHER,
  ROOT,
  capability,
  depsWith,
  documents,
  filesystem,
  finding,
} from "./command-support.js";
import { planStatuses } from "./plan.js";
import { rewriteStatuses } from "./rewrite.js";

vi.mock("../kb/index.js", () => ({ readDomainDocuments: vi.fn() }));
vi.mock("./adr-statuses.js", () => ({ decidedByStatuses: vi.fn() }));
vi.mock("./gather.js", () => ({ gatherFacts: vi.fn() }));
vi.mock("./plan.js", () => ({ planStatuses: vi.fn() }));
vi.mock("./rewrite.js", () => ({ rewriteStatuses: vi.fn() }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(gatherFacts).mockResolvedValue(FACTS);
});

describe("a problem in a CAPABILITIES file", () => {
  it.each(["read-only", "check", "write"] as const)(
    "refuses %s with exit 1 and writes nothing",
    async (mode) => {
      documents([capability("kb-check", "built")], {
        problems: [finding(FILE, "capabilities entry has no title")],
      });
      vi.mocked(planStatuses).mockReturnValue({
        statuses: [
          { capability: capability("kb-check", "built"), computed: "proven" },
        ],
        problems: [],
      });
      const fs = filesystem({});
      const { code, report } = await capabilityStatus(mode, depsWith(fs));
      expect(code).toBe(1);
      expect(report.problems).toEqual([
        finding(FILE, "capabilities entry has no title"),
      ]);
      expect(fs.writeFile).not.toHaveBeenCalled();
    },
  );

  it("does not refuse for a problem in a charter, which is not a capability", async () => {
    documents([capability("kb-check", "built")], {
      problems: [
        finding(
          "docs/domains/knowledge/CHARTER.md",
          "frontmatter owns is missing",
        ),
      ],
    });
    vi.mocked(planStatuses).mockReturnValue({
      statuses: [
        { capability: capability("kb-check", "built"), computed: "built" },
      ],
      problems: [],
    });
    const { code, report } = await capabilityStatus(
      "check",
      depsWith(filesystem({})),
    );
    expect(code).toBe(0);
    expect(report.problems).toEqual([]);
  });
});

describe("a capability with no decided evidence", () => {
  it("refuses every mode, and is named by the planner's problem", async () => {
    const undecided = finding(
      FILE,
      "capability kb-check has no decided evidence",
    );
    documents([capability("kb-check", "built")], {
      plan: { problems: [undecided], statuses: [] },
    });
    const fs = filesystem({});
    for (const mode of ["read-only", "check", "write"] as const) {
      const { code, report } = await capabilityStatus(mode, depsWith(fs));
      expect(code).toBe(1);
      expect(report.problems).toEqual([undecided]);
    }
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("a decided-by ADR that names no single ADR", () => {
  it("refuses every mode with the resolver's problem, and writes nothing", async () => {
    const missing = finding(
      FILE,
      "capability kb-check decided-by names ADR 999, which does not exist",
    );
    documents([capability("kb-check", "built")], {
      adrs: { statuses: new Map(), problems: [missing] },
    });
    const fs = filesystem({});
    for (const mode of ["read-only", "check", "write"] as const) {
      const { code, report } = await capabilityStatus(mode, depsWith(fs));
      expect(code).toBe(1);
      expect(report.problems).toEqual([missing]);
    }
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("a status that cannot be rewritten", () => {
  it("refuses, naming the capability, and writes no file, not even the ones that could be rewritten", async () => {
    const first = capability("kb-check", "built");
    const second = capability("kb-links", "built", OTHER);
    documents([first, second]);
    vi.mocked(planStatuses).mockReturnValue({
      statuses: [
        { capability: first, computed: "proven" },
        { capability: second, computed: "proven" },
      ],
      problems: [],
    });
    const fs = filesystem({
      [`${ROOT}/${FILE}`]: "a",
      [`${ROOT}/${OTHER}`]: "b",
    });
    vi.mocked(rewriteStatuses).mockImplementation((text) =>
      text === "a" ? "a-rewritten" : text,
    );

    const { code, report } = await capabilityStatus("write", depsWith(fs));

    expect(code).toBe(1);
    expect(report.problems).toEqual([
      {
        file: OTHER,
        line: 6,
        message: "capability kb-links status could not be rewritten",
        fix: "write its status as a quoted or bare token on its own line of the capabilities list",
      },
    ]);
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(report.written).toEqual([]);
  });
});
