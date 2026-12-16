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

test("a service named in the plan catalog loads its plan file name with its name and organization", async () => {
  files = {
    "/repo/infra/services/undercurrent.yaml": manifest("undercurrent"),
    [catalog]: "undercurrent 24-undercurrent-cockpit.md\n",
  };
  expect(await loadServiceRecords("/repo", "local")).toEqual([
    {
      name: "undercurrent",
      organization: "platform",
      plan: "24-undercurrent-cockpit.md",
    },
  ]);
});

test("a service with no catalog line loads as before, with no plan key", async () => {
  files = {
    "/repo/infra/services/shop.yaml": manifest("shop"),
    [catalog]: "undercurrent 24-undercurrent-cockpit.md\n",
  };
  const [record] = await loadServiceRecords("/repo", "local");
  expect(record).toEqual({ name: "shop", organization: "platform" });
  expect(record).not.toHaveProperty("plan");
});

test("a catalog plan that points outside infra/plans fails for a slash, a backslash or a dot-dot, naming the line", async () => {
  for (const plan of ["nested/plan.md", "nested\\plan.md", "../secret.md"]) {
    files = {
      "/repo/infra/services/shop.yaml": manifest("shop"),
      [catalog]: `shop ${plan}\n`,
    };
    await expect(loadServiceRecords("/repo", "local")).rejects.toThrow(
      `tools/kore/src/config/service-plans.txt: line 1: the plan of shop must name a file directly in infra/plans/, with no slash and no "..": ${JSON.stringify(plan)} is not such a file name`,
    );
  }
});

test("a repository with no plan catalog loads every service with no plan key", async () => {
  vi.mocked(readFile).mockImplementation(async (path) => {
    if (String(path) === catalog) {
      throw Object.assign(new Error("no such file"), { code: "ENOENT" });
    }
    return files[path as string] ?? "";
  });
  files = {
    "/repo/infra/services/shop.yaml": manifest("shop"),
  };
  expect(await loadServiceRecords("/repo", "local")).toEqual([
    { name: "shop", organization: "platform" },
  ]);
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
