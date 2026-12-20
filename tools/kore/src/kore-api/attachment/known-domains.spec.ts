import { access, readdir } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import { knownDomains, knownDomainsUnder } from "./known-domains.js";

vi.mock("node:fs/promises");

const ROOT = "/repo";
const DOMAINS = join(ROOT, "docs", "domains");

const charters = new Set([
  "agent-runtime/CHARTER.md",
  "identity/CHARTER.md",
  "kore-api/CHARTER.md",
]);

const fakeExists = async (path: string): Promise<boolean> => charters.has(path);

function fileError(code: string): Error {
  return Object.assign(new Error(code), { code });
}

function entry(
  name: string,
  directory: boolean,
): { name: string; isDirectory: () => boolean } {
  return { name, isDirectory: () => directory };
}

beforeEach(() => {
  vi.clearAllMocks();
});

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

test("lists the domain folders under docs/domains of the root that hold a CHARTER.md", async () => {
  vi.mocked(readdir).mockResolvedValue([
    entry("kore-api", true),
    entry("README.md", false),
    entry("identity", true),
    entry("scratch", true),
    entry("agent-runtime", true),
  ] as never);
  vi.mocked(access).mockImplementation(async (path) => {
    const charter = [...charters].find(
      (relative) => join(DOMAINS, relative) === path,
    );
    if (charter === undefined) {
      throw fileError("ENOENT");
    }
  });

  await expect(knownDomainsUnder(ROOT)).resolves.toEqual([
    "agent-runtime",
    "identity",
    "kore-api",
  ]);
  expect(readdir).toHaveBeenCalledWith(DOMAINS, { withFileTypes: true });
  expect(access).toHaveBeenCalledWith(join(DOMAINS, "identity", "CHARTER.md"));
});

test("fails with the domain folder and a next step when docs/domains cannot be read", async () => {
  vi.mocked(readdir).mockRejectedValue(fileError("EACCES"));

  const listing = knownDomainsUnder(ROOT);

  await expect(listing).rejects.toThrow(
    `The domain folder ${DOMAINS} cannot be read`,
  );
  await expect(listing).rejects.toThrow("then deploy again");
});

test("fails with the domain folder and a next step when a CHARTER.md cannot be read", async () => {
  const folder = join(DOMAINS, "identity");
  vi.mocked(readdir).mockResolvedValue([entry("identity", true)] as never);
  vi.mocked(access).mockRejectedValue(fileError("EACCES"));

  const listing = knownDomainsUnder(ROOT);

  await expect(listing).rejects.toThrow(
    `The domain folder ${folder} cannot be read`,
  );
  await expect(listing).rejects.toThrow("then deploy again");
});
