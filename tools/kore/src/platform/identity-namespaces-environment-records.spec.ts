import { readdir, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { readServiceRecords } from "./identity-namespaces-support.js";

vi.mock("node:fs/promises");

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
  files = {
    "/repo/infra/services/shop.yaml": manifest("shop"),
    "/repo/infra/environments/local/records/blog.yaml": manifest("blog"),
  };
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

test("the identity check reads the records folder of local, so a record there takes part in the namespace check", async () => {
  const records = await readServiceRecords("/repo", "local");
  expect(records.map(({ name }) => name)).toEqual(["shop", "blog"]);
});

test("the identity check of prod reads no record of the records folder of local", async () => {
  const records = await readServiceRecords("/repo", "prod");
  expect(records.map(({ name }) => name)).toEqual(["shop"]);
});
