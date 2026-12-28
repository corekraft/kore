import { readdir, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { loadServiceRecords } from "./service-registrations.js";

vi.mock("node:fs/promises");
vi.mock("./features.js");
vi.mock("./platform-domain.js");
vi.mock("./foreign-certificates.js");

let files: Record<string, string> = {};

function manifest(name: string): string {
  return JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name },
    spec: { organization: "platform" },
  });
}

beforeEach(() => {
  files = {};
  vi.mocked(readdir).mockImplementation(
    async (directory) =>
      Object.keys(files)
        .filter((path) => path.startsWith(`${String(directory)}/`))
        .map((path) => path.slice(`${String(directory)}/`.length))
        .filter((entry) => !entry.includes("/")) as never,
  );
  vi.mocked(readFile).mockImplementation(
    async (path) => files[path as string] ?? "",
  );
});

async function namesLoadedFor(environment: string): Promise<string[]> {
  return (await loadServiceRecords("/repo", environment)).map(
    (record) => record.name,
  );
}

async function failureFor(environment: string): Promise<string | undefined> {
  try {
    await loadServiceRecords("/repo", environment);
    return undefined;
  } catch (error) {
    return (error as Error).message;
  }
}

test("local loads a record that only its records folder holds", async () => {
  files = {
    "/repo/infra/environments/local/records/blog.yaml": manifest("blog"),
  };
  expect(await namesLoadedFor("local")).toEqual(["blog"]);
});

test("prod loads no record of the records folder of local, so a stage record never reaches prod", async () => {
  files = {
    "/repo/infra/environments/local/records/blog.yaml": manifest("blog"),
    "/repo/infra/services/shop.yaml": manifest("shop"),
  };
  expect(await namesLoadedFor("prod")).toEqual(["shop"]);
});

test("a name that both infra/services and the records folder hold is refused, and the error names both files", async () => {
  files = {
    "/repo/infra/services/shop.yaml": manifest("shop"),
    "/repo/infra/environments/local/records/shop.yaml": manifest("shop"),
  };
  expect(await failureFor("local")).toBe(
    "infra/environments/local/records/shop.yaml: the registered Service name shop is already registered in infra/services/shop.yaml",
  );
});

test("a bad record in the records folder gives the same error as a bad record in infra/services", async () => {
  files = { "/repo/infra/services/shop.yaml": "kind: [" };
  const inServices = await failureFor("local");
  files = {
    "/repo/infra/environments/local/records/shop.yaml": "kind: [",
  };
  const inRecords = await failureFor("local");
  expect(inServices).toBeDefined();
  expect(inRecords).toBe(
    inServices?.replaceAll(
      "infra/services/shop.yaml",
      "infra/environments/local/records/shop.yaml",
    ),
  );
});
