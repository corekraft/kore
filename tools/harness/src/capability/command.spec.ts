// The status run in each mode: read-only by default, --check fails on any difference, and --write rewrites only the status tokens that differ, file by file. Every step it runs is mocked, so this spec tests only the run's own choices (ADR 0098, #2281).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, describe, expect, it, vi } from "vitest";
import { readDomainDocuments } from "../kb/index.js";
import { decidedByStatuses } from "./adr-statuses.js";
import { gatherFacts } from "./gather.js";
import { capabilityStatus, type StatusDeps } from "./command.js";
import {
  AS_OF,
  FACTS,
  FILE,
  OTHER,
  ROOT,
  capability,
  depsWith,
  documents,
  filesystem,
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

describe("read-only (the default)", () => {
  it("reports each capability's computed rung and whether it differs, exits 0, and writes nothing", async () => {
    documents([
      capability("kb-check", "built"),
      capability("kb-links", "proven", OTHER),
    ]);
    vi.mocked(planStatuses).mockReturnValue({
      statuses: [
        { capability: capability("kb-check", "built"), computed: "built" },
        {
          capability: capability("kb-links", "proven", OTHER),
          computed: "live",
        },
      ],
      problems: [],
    });
    const fs = filesystem({});

    const { code, report } = await capabilityStatus("read-only", depsWith(fs));

    expect(code).toBe(0);
    expect(report.capabilities).toEqual([
      expect.objectContaining({
        id: "kb-check",
        computed: "built",
        changed: false,
      }),
      expect.objectContaining({
        id: "kb-links",
        computed: "live",
        changed: true,
      }),
    ]);
    expect(report.written).toEqual([]);
    expect(report.problems).toEqual([]);
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(rewriteStatuses).not.toHaveBeenCalled();
  });

  it("gathers the facts of the capabilities the documents read, through the source, and plans from them", async () => {
    const built = capability("kb-check", "built");
    documents([built]);
    const deps: StatusDeps = depsWith(filesystem({}));
    await capabilityStatus("read-only", deps);
    expect(readDomainDocuments).toHaveBeenCalledWith(deps.tree);
    expect(gatherFacts).toHaveBeenCalledWith([built], deps.source);
    expect(planStatuses).toHaveBeenCalledWith([built], new Map(), FACTS, AS_OF);
  });

  it("resolves the decided-by ADRs itself, listing folders through its file system and reading each ADR through its tree, and plans with their statuses", async () => {
    const decided = { ...capability("kb-check", "built"), decidedBy: [193] };
    const statuses = new Map([[193, "accepted"]]);
    documents([decided], { adrs: { statuses, problems: [] } });
    const read = vi.fn(() => "adr text");
    const base = depsWith(filesystem({}));
    const deps: StatusDeps = { ...base, tree: { ...base.tree, read } };

    await capabilityStatus("read-only", deps);

    expect(decidedByStatuses).toHaveBeenCalledWith([decided], {
      fs: deps.fs,
      root: ROOT,
      read: expect.any(Function),
    });
    const resolver = vi.mocked(decidedByStatuses).mock.calls.at(0)?.[1];
    expect(resolver?.read("docs/decisions/0193-a.md")).toBe("adr text");
    expect(read).toHaveBeenCalledWith("docs/decisions/0193-a.md");
    expect(planStatuses).toHaveBeenCalledWith(
      [decided],
      statuses,
      FACTS,
      AS_OF,
    );
  });
});

describe("check", () => {
  it("exits 0 when every status already holds its evidence", async () => {
    documents([capability("kb-check", "built")]);
    vi.mocked(planStatuses).mockReturnValue({
      statuses: [
        { capability: capability("kb-check", "built"), computed: "built" },
      ],
      problems: [],
    });
    const fs = filesystem({});
    const { code, report } = await capabilityStatus("check", depsWith(fs));
    expect(code).toBe(0);
    expect(report.capabilities[0]?.changed).toBe(false);
    expect(fs.writeFile).not.toHaveBeenCalled();
  });

  it("exits 1 when any status differs from its evidence, and writes nothing", async () => {
    documents([capability("kb-check", "built")]);
    vi.mocked(planStatuses).mockReturnValue({
      statuses: [
        { capability: capability("kb-check", "built"), computed: "proven" },
      ],
      problems: [],
    });
    const fs = filesystem({});
    const { code, report } = await capabilityStatus("check", depsWith(fs));
    expect(code).toBe(1);
    expect(report.capabilities[0]).toMatchObject({
      computed: "proven",
      changed: true,
    });
    expect(fs.writeFile).not.toHaveBeenCalled();
  });
});

describe("write", () => {
  it("rewrites only the status tokens that differ, file by file, and names each file it wrote", async () => {
    const first = capability("kb-check", "built");
    const second = capability("kb-links", "built");
    const third = capability("kb-owners", "built", OTHER);
    documents([first, second, third]);
    vi.mocked(planStatuses).mockReturnValue({
      statuses: [
        { capability: first, computed: "proven" },
        { capability: second, computed: "built" },
        { capability: third, computed: "live" },
      ],
      problems: [],
    });
    const fs = filesystem({
      [`${ROOT}/${FILE}`]: "knowledge",
      [`${ROOT}/${OTHER}`]: "platform",
    });
    vi.mocked(rewriteStatuses).mockImplementation((text) => `${text}!`);

    const { code, report } = await capabilityStatus("write", depsWith(fs));

    expect(code).toBe(0);
    expect(rewriteStatuses).toHaveBeenCalledTimes(2);
    expect(rewriteStatuses).toHaveBeenCalledWith(
      "knowledge",
      new Map([["kb-check", "proven"]]),
    );
    expect(rewriteStatuses).toHaveBeenCalledWith(
      "platform",
      new Map([["kb-owners", "live"]]),
    );
    expect(fs.writeFile).toHaveBeenCalledWith(`${ROOT}/${FILE}`, "knowledge!");
    expect(fs.writeFile).toHaveBeenCalledWith(`${ROOT}/${OTHER}`, "platform!");
    expect(report.written).toEqual([FILE, OTHER]);
  });

  it("writes nothing when every status already holds its evidence, so a second run changes nothing", async () => {
    documents([capability("kb-check", "proven")]);
    vi.mocked(planStatuses).mockReturnValue({
      statuses: [
        { capability: capability("kb-check", "proven"), computed: "proven" },
      ],
      problems: [],
    });
    const fs = filesystem({});
    const { code, report } = await capabilityStatus("write", depsWith(fs));
    expect(code).toBe(0);
    expect(report.written).toEqual([]);
    expect(fs.writeFile).not.toHaveBeenCalled();
    expect(rewriteStatuses).not.toHaveBeenCalled();
  });
});
