// The capability item reader: each listed item comes back with its capability and product, the hand-written status comes back for the mismatch check, and the kb reader's problems come back unchanged. The kb reader is mocked, so this spec tests only the reader's own steps (ADR 0098).
// Docs: docs/decisions/0193-each-domain-keeps-its-own-charter-capabilities-glossary-and-adrs.md

import { beforeEach, expect, test, vi } from "vitest";
import {
  readDomainDocuments,
  type Capability,
  type DomainDocuments,
  type TreeDeps,
} from "../kb/index.js";
import { readCapabilityItems } from "./capabilities-read.js";

vi.mock("../kb/index.js", () => ({
  readDomainDocuments: vi.fn(),
}));

const FILE = "docs/domains/knowledge/CAPABILITIES.md";
const deps: TreeDeps = { files: () => [], read: () => null };

beforeEach(() => {
  vi.clearAllMocks();
});

/** A capability as the kb reader returns it; the fields a test does not name keep these values. */
const capability = (overrides: Partial<Capability> = {}): Capability => ({
  file: FILE,
  domain: "knowledge",
  line: 6,
  id: "kb-check",
  title: "Knowledge health check",
  status: "built",
  flag: { kind: "flag", name: "kb.health" },
  products: ["kore-local"],
  items: [2278, 2343],
  decidedBy: [],
  environments: new Map(),
  ...overrides,
});

/** The kb reader's result for the given capabilities and problems. */
const documents = (
  capabilities: Capability[],
  problems: DomainDocuments["problems"] = [],
): DomainDocuments => ({
  charters: [],
  capabilities,
  problems,
  adrs: new Map(),
});

test("every listed item comes back with its capability and each product it serves", () => {
  vi.mocked(readDomainDocuments).mockReturnValue(
    documents([
      capability({
        products: ["kore-local", "kore-vps"],
        items: [2278, 2343],
      }),
    ]),
  );

  const result = readCapabilityItems(deps);

  expect(result.items).toEqual([
    {
      item: 2278,
      capability: "kb-check",
      product: "kore-local",
      status: "built",
      domain: "knowledge",
      file: FILE,
    },
    {
      item: 2343,
      capability: "kb-check",
      product: "kore-local",
      status: "built",
      domain: "knowledge",
      file: FILE,
    },
    {
      item: 2278,
      capability: "kb-check",
      product: "kore-vps",
      status: "built",
      domain: "knowledge",
      file: FILE,
    },
    {
      item: 2343,
      capability: "kb-check",
      product: "kore-vps",
      status: "built",
      domain: "knowledge",
      file: FILE,
    },
  ]);
});

test("each item row keeps the hand-written status as written, for the mismatch check", () => {
  vi.mocked(readDomainDocuments).mockReturnValue(
    documents([
      capability({ id: "kb-check", status: "proven", items: [2278] }),
      capability({ id: "kb-status", status: "decided", items: [2281] }),
    ]),
  );

  const statuses = readCapabilityItems(deps).items.map((row) => [
    row.capability,
    row.status,
  ]);

  expect(statuses).toEqual([
    ["kb-check", "proven"],
    ["kb-status", "decided"],
  ]);
});

test("a capability that lists no items is still returned with its status, and adds no item rows", () => {
  const contract = capability({
    id: "kb-status",
    status: "contract",
    items: [],
  });
  vi.mocked(readDomainDocuments).mockReturnValue(documents([contract]));

  const result = readCapabilityItems(deps);

  expect(result.capabilities).toEqual([contract]);
  expect(result.capabilities[0]?.status).toBe("contract");
  expect(result.items).toEqual([]);
});

test("the kb reader's problems come back unchanged, each naming its file and line", () => {
  const problem = {
    file: FILE,
    line: 7,
    message: "capabilities status is not a non-empty string",
    fix: "write status as text",
  };
  vi.mocked(readDomainDocuments).mockReturnValue(documents([], [problem]));

  const result = readCapabilityItems(deps);

  expect(result.problems).toEqual([problem]);
  expect(result.items).toEqual([]);
});

test("a malformed entry the kb reader left out contributes no item rows, and its problem is reported", () => {
  const valid = capability({ id: "kb-check", items: [2278] });
  const problem = {
    file: FILE,
    line: 12,
    message: "items is not a list of issue numbers",
    fix: "list the issue numbers the capability is built in, e.g. items: [2278]",
  };
  vi.mocked(readDomainDocuments).mockReturnValue(documents([valid], [problem]));

  const result = readCapabilityItems(deps);

  expect(result.items.map((row) => row.capability)).toEqual(["kb-check"]);
  expect(result.problems).toEqual([problem]);
});

test("the reader reads the tree through the kb public surface with the caller's deps", () => {
  vi.mocked(readDomainDocuments).mockReturnValue(documents([]));

  readCapabilityItems(deps);

  expect(readDomainDocuments).toHaveBeenCalledTimes(1);
  expect(readDomainDocuments).toHaveBeenCalledWith(deps);
});
