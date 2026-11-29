// The decided-by ADRs the flow ladder reads: the accept date of each accepted ADR, the lookup's problems left out since kb-check reports them, and the ADR files the tree preloads. The capability domain's resolver is mocked, since it is another domain's function (ADR 0098).
import { beforeEach, expect, it, vi } from "vitest";
import { decidedByStatuses } from "../capability/index.js";
import type { Capability, TreeDeps } from "../kb/index.js";
import type { FileSystem } from "../runtime/index.js";
import { ADR_FILE, decidedByAdrs } from "./ladder-adrs.js";

vi.mock("../capability/index.js", () => ({ decidedByStatuses: vi.fn() }));

const ROOT = "/repo";
const ADR = "docs/decisions/0193-each-domain.md";
const ADR_TEXT = "---\nstatus: accepted\ndate: 2026-11-28\n---\n";
const ACCEPTED_AT = new Date("2026-11-28T00:00:00Z");
const SUPERSEDED_AT = new Date("2026-11-20T00:00:00Z");

const capability: Capability = {
  file: "docs/domains/knowledge/CAPABILITIES.md",
  domain: "knowledge",
  id: "kb-check",
  title: "Knowledge health check",
  status: "decided",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [],
  line: 1,
  decidedBy: [193, 190],
  environments: new Map(),
};

const tree: TreeDeps = {
  files: () => [],
  read: () => null,
};

const fs = { isDirectory: vi.fn(), readdir: vi.fn() } as unknown as FileSystem;

beforeEach(() => {
  vi.clearAllMocks();
});

it("gives the accept date of each accepted ADR, and no date for one that is not accepted", async () => {
  vi.mocked(decidedByStatuses).mockResolvedValue({
    statuses: new Map([
      [193, "accepted"],
      [190, "superseded"],
    ]),
    dates: new Map([
      [193, ACCEPTED_AT],
      [190, SUPERSEDED_AT],
    ]),
    problems: [],
  });

  const adrs = await decidedByAdrs(
    { capabilities: [capability] },
    fs,
    ROOT,
    tree,
  );

  expect(adrs).toEqual(new Map([[193, ACCEPTED_AT]]));
});

it("leaves out an accepted ADR whose date names no day, since it cannot be placed in time", async () => {
  vi.mocked(decidedByStatuses).mockResolvedValue({
    statuses: new Map([[193, "accepted"]]),
    dates: new Map(),
    problems: [],
  });

  const adrs = await decidedByAdrs(
    { capabilities: [capability] },
    fs,
    ROOT,
    tree,
  );

  expect(adrs).toEqual(new Map());
});

it("counts a listed number that names no single ADR as nothing, and prints no problem for it, since kb-check reports it", async () => {
  vi.mocked(decidedByStatuses).mockResolvedValue({
    statuses: new Map(),
    dates: new Map(),
    problems: [
      {
        file: capability.file,
        line: 1,
        message: "capability kb-check decided-by names ADR 999",
        fix: "name an ADR that exists",
      },
    ],
  });

  const adrs = await decidedByAdrs(
    { capabilities: [capability] },
    fs,
    ROOT,
    tree,
  );

  expect(adrs).toEqual(new Map());
});

it("resolves the documents' capabilities through the lookup, which reads each ADR's text from the tree", async () => {
  vi.mocked(decidedByStatuses).mockResolvedValue({
    statuses: new Map(),
    dates: new Map(),
    problems: [],
  });
  const withText: TreeDeps = {
    files: () => [ADR],
    read: (path) => (path === ADR ? ADR_TEXT : null),
  };

  await decidedByAdrs({ capabilities: [capability] }, fs, ROOT, withText);

  const [listed, deps] = vi.mocked(decidedByStatuses).mock.calls[0] ?? [];
  expect(listed).toEqual([capability]);
  expect(deps).toMatchObject({ fs, root: ROOT });
  expect(deps?.read(ADR)).toBe(ADR_TEXT);
});

it("preloads an ADR file at the root or in a domain folder, and no other file", () => {
  expect(ADR_FILE.test("docs/decisions/0193-each-domain.md")).toBe(true);
  expect(ADR_FILE.test("docs/domains/knowledge/decisions/0190-x.md")).toBe(
    true,
  );
  expect(ADR_FILE.test("docs/decisions/moved.md")).toBe(false);
  expect(ADR_FILE.test("docs/decisions/0193-each-domain.txt")).toBe(false);
  expect(ADR_FILE.test("docs/domains/knowledge/CAPABILITIES.md")).toBe(false);
});
