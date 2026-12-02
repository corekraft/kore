import { vi } from "vitest";
import {
  readDomainDocuments,
  type Capability,
  type Finding,
} from "../kb/index.js";
import { decidedByStatuses, type AdrStatuses } from "./adr-statuses.js";
import type { EvidenceSource, GatheredFacts } from "./gather.js";
import { planStatuses, type Plan } from "./plan.js";
import type { StatusDeps, StatusFileSystem } from "./command.js";

export const FILE = "docs/domains/knowledge/CAPABILITIES.md";
export const OTHER = "docs/domains/platform/CAPABILITIES.md";
export const ROOT = "/repo";
export const AS_OF = new Date("2026-11-29T00:00:00Z");
export const FACTS: GatheredFacts = { items: new Map(), flags: new Map() };

export function capability(
  id: string,
  status: Capability["status"],
  file = FILE,
): Capability {
  return {
    file,
    domain: file.split("/")[2] ?? "",
    line: 6,
    id,
    title: id,
    status,
    flag: { kind: "flag", name: `${id}.flag` },
    products: ["kore-local"],
    items: [],
    decidedBy: [],
    environments: new Map(),
  };
}

export const finding = (file: string, message: string): Finding => ({
  file,
  line: 1,
  message,
  fix: "fix it",
});

export function filesystem(files: Record<string, string>) {
  return {
    readFile: vi.fn((path: string) => Promise.resolve(files[path] ?? "")),
    writeFile: vi.fn(() => Promise.resolve()),
    isDirectory: vi.fn(() => Promise.resolve(false)),
    readdir: vi.fn(() => Promise.resolve([])),
  };
}

const METHODS = ["readFile", "writeFile", "isDirectory", "readdir"] as const;

export function isStatusFileSystem(value: unknown): value is StatusFileSystem {
  return (
    typeof value === "object" &&
    value !== null &&
    METHODS.every((method) => typeof Reflect.get(value, method) === "function")
  );
}

export function depsWith(fs: unknown): StatusDeps {
  if (!isStatusFileSystem(fs)) {
    throw new Error(
      "depsWith needs a file system with readFile, writeFile, isDirectory and readdir",
    );
  }
  return {
    root: ROOT,
    fs,
    tree: { files: () => [], read: () => null },
    source: {} as EvidenceSource,
    clock: { now: () => AS_OF, sleep: () => Promise.resolve() },
  };
}

export const NO_ADRS: AdrStatuses = {
  statuses: new Map(),
  dates: new Map(),
  problems: [],
};

export function documents(
  capabilities: Capability[],
  options: {
    problems?: Finding[];
    plan?: Partial<Plan>;
    adrs?: AdrStatuses;
  } = {},
): void {
  vi.mocked(readDomainDocuments).mockReturnValue({
    charters: [],
    capabilities,
    problems: options.problems ?? [],
  });
  vi.mocked(decidedByStatuses).mockResolvedValue(options.adrs ?? NO_ADRS);
  vi.mocked(planStatuses).mockReturnValue({
    statuses: capabilities.map((item) => ({
      capability: item,
      computed: "proven",
    })),
    problems: [],
    ...options.plan,
  });
}
