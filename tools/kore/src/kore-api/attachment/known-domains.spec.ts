import { access, readdir } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { knownDomains, knownDomainsUnder } from "./known-domains.js";

vi.mock("node:fs/promises", () => ({ readdir: vi.fn(), access: vi.fn() }));

const charters = new Set([
  "agent-runtime/CHARTER.md",
  "identity/CHARTER.md",
  "kore-api/CHARTER.md",
]);

const fakeExists = async (path: string): Promise<boolean> => charters.has(path);

test("returns the slugs of the domain folders that hold a charter, sorted", async () => {
  const listing = [
    "kore-api",
    "README.md",
    "identity",
    "scratch",
    "agent-runtime",
  ];

  await expect(knownDomains(async () => listing, fakeExists)).resolves.toEqual([
    "agent-runtime",
    "identity",
    "kore-api",
  ]);
});

test("returns an empty list when the domain folder listing is empty", async () => {
  await expect(knownDomains(async () => [], fakeExists)).resolves.toEqual([]);
});

beforeEach(() => {
  vi.clearAllMocks();
});

test("lists the folders under the root's docs/domains that hold a charter", async () => {
  const domains = join("/root", "docs", "domains");
  vi.mocked(readdir).mockResolvedValue([
    { name: "kore-api", isDirectory: () => true },
    { name: "scratch", isDirectory: () => true },
  ] as never);
  vi.mocked(access).mockImplementation(async (path) => {
    if (String(path) === join(domains, "kore-api", "CHARTER.md")) {
      return;
    }
    throw new Error(`ENOENT: no such file, access '${String(path)}'`);
  });

  await expect(knownDomainsUnder("/root")).resolves.toEqual(["kore-api"]);
  expect(readdir).toHaveBeenCalledWith(domains, { withFileTypes: true });
});

test("names the docs/domains folder when the folder cannot be read", async () => {
  const domains = join("/root", "docs", "domains");
  vi.mocked(readdir).mockRejectedValue(new Error("ENOENT"));

  await expect(knownDomainsUnder("/root")).rejects.toThrow(domains);
});
