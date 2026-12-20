import { readdir, readFile } from "node:fs/promises";
import { beforeEach, expect, test, vi } from "vitest";
import { loadServiceRecords } from "./service-registrations.js";

vi.mock("node:fs/promises");
vi.mock("./features.js");
vi.mock("./platform-domain.js");
vi.mock("./foreign-certificates.js");

let files: Record<string, string> = {};

function manifest(name: string, organization = "platform"): string {
  return JSON.stringify({
    apiVersion: "platform.kore.dev/v1alpha1",
    kind: "Service",
    metadata: { name },
    spec: { organization },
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

test("a registration in block style gives the same record as the same registration in JSON", async () => {
  files = {
    "/repo/infra/services/shop.yaml": [
      "apiVersion: platform.kore.dev/v1alpha1",
      "kind: Service",
      "metadata:",
      "  name: shop",
      "spec:",
      "  organization: platform",
      "",
    ].join("\n"),
  };
  const fromBlock = await loadServiceRecords("/repo", "local");
  files = { "/repo/infra/services/shop.yaml": manifest("shop") };
  expect(fromBlock).toEqual(await loadServiceRecords("/repo", "local"));
});

test("a registration with a YAML syntax fault fails, naming the file and the fault", async () => {
  files = {
    "/repo/infra/services/shop.yaml": "kind: Service\n  metadata: [\n",
  };
  await expect(loadServiceRecords("/repo", "local")).rejects.toThrow(
    /^infra\/services\/shop\.yaml: a registration must be valid YAML, in block or flow style: .*line \d+/,
  );
});

test("the records are each registered Service's name and organization, sorted by name, so a probe target can name its host", async () => {
  files = {
    "/repo/infra/services/shop.yaml": manifest("shop"),
    "/repo/infra/environments/local/services/blog.json": manifest(
      "blog",
      "canary",
    ),
  };
  expect(await loadServiceRecords("/repo", "local")).toEqual([
    { name: "blog", organization: "canary" },
    { name: "shop", organization: "platform" },
  ]);
});

test("the records keep the environments list that a Service names, and a Service with no list has none, so the observability filter can read it", async () => {
  files = {
    "/repo/infra/services/shop.yaml": JSON.stringify({
      apiVersion: "platform.kore.dev/v1alpha1",
      kind: "Service",
      metadata: { name: "shop" },
      spec: { organization: "platform", environments: ["local", "prod"] },
    }),
    "/repo/infra/environments/local/services/blog.json": manifest("blog"),
  };
  expect(await loadServiceRecords("/repo", "local")).toStrictEqual([
    { name: "blog", organization: "platform" },
    {
      name: "shop",
      organization: "platform",
      environments: ["local", "prod"],
    },
  ]);
});

test("a registration with no spec.organization fails, naming the file and the field it needs", async () => {
  files = {
    "/repo/infra/services/shop.yaml": JSON.stringify({
      kind: "Service",
      metadata: { name: "shop" },
      spec: {},
    }),
  };
  await expect(loadServiceRecords("/repo", "local")).rejects.toThrow(
    "infra/services/shop.yaml: the Service manifest needs spec.organization, a DNS label naming the organization the Service belongs to",
  );
});

test("a Service in both the legacy registrations and the environment's records takes the organization of the environment's record", async () => {
  files = {
    "/repo/infra/services/shop.yaml": manifest("shop"),
    "/repo/infra/environments/local/services/shop.json": manifest(
      "shop",
      "canary",
    ),
  };
  expect(await loadServiceRecords("/repo", "local")).toEqual([
    { name: "shop", organization: "canary" },
  ]);
  expect(await loadServiceRecords("/repo", "vps")).toEqual([
    { name: "shop", organization: "platform" },
  ]);
});

const catalog = "/repo/tools/kore/src/config/service-plans.txt";

test("a service named in the plan catalog loads exactly as before, with no plan key", async () => {
  files = {
    "/repo/infra/services/undercurrent.yaml": manifest("undercurrent"),
    [catalog]: "undercurrent 24-undercurrent-cockpit.md\n",
  };
  const [record] = await loadServiceRecords("/repo", "local");
  expect(record).toEqual({ name: "undercurrent", organization: "platform" });
  expect(record).not.toHaveProperty("plan");
});

test("with no catalog line, the records of either registration directory are unchanged", async () => {
  files = {
    "/repo/infra/services/shop.yaml": manifest("shop"),
    "/repo/infra/environments/local/services/blog.json": manifest(
      "blog",
      "canary",
    ),
  };
  expect(await loadServiceRecords("/repo", "local")).toEqual([
    { name: "blog", organization: "canary" },
    { name: "shop", organization: "platform" },
  ]);
});
