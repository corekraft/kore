import { expect, test } from "vitest";
import { knownDomains } from "./known-domains.js";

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
