import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { knownDomainsUnder } from "./known-domains.js";
import type { ProductDeclaration } from "./model.js";
import {
  ServiceRecordRequestReader,
  type ServiceFiles,
} from "./request-reader.js";

const repositoryRoot = fileURLToPath(
  new URL("../../../../../", import.meta.url),
);

const undercurrent: ProductDeclaration = {
  product: "undercurrent",
  intake: "pushed",
  kinds: ["service", "agent"],
};

const realServiceFiles: ServiceFiles = {
  read: (path) => readFile(join(repositoryRoot, path), "utf8"),
  hasFlagsFile: async () => false,
};

test("gives each request for the real Undercurrent service record the domain undercurrent", async () => {
  const reader = new ServiceRecordRequestReader(
    [undercurrent],
    realServiceFiles,
  );
  const requests = await reader.read("undercurrent");
  expect(requests.length).toBeGreaterThan(0);
  expect(
    requests.filter((request) => request.domain !== "undercurrent"),
  ).toStrictEqual([]);
});

test("lists undercurrent among the known domains of the repository", async () => {
  expect(await knownDomainsUnder(repositoryRoot)).toContain("undercurrent");
});
