import { readdir, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { loadServiceRecords } from "./service-registrations.js";

vi.mock("node:fs/promises");
vi.mock("./features.js");
vi.mock("./platform-domain.js");
vi.mock("./foreign-certificates.js");

let files: Record<string, string> = {};

const slo = {
  objective: 99.9,
  errorQuery: "errors",
  totalQuery: "total",
};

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

test("a Service that declares an slo carries it on its record, so the observability chart can receive it", async () => {
  files = {
    "/repo/infra/environments/local/services/leads.json": JSON.stringify({
      apiVersion: "platform.kore.dev/v1alpha1",
      kind: "Service",
      metadata: { name: "leads" },
      spec: { organization: "platform", slo },
    }),
  };
  expect(await loadServiceRecords("/repo", "local")).toEqual([
    { name: "leads", organization: "platform", slo },
  ]);
});
