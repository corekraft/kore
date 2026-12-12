import { readFile } from "node:fs/promises";
import { expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import {
  serviceReleaseSchema,
  serviceSpecSchema,
  type ServiceSchemaInput,
} from "./service-schema.js";

vi.mock("node:fs/promises");

const chartText = "apiVersion: apiextensions.crossplane.io/v2";
const templateText = "apiVersion: apiextensions.crossplane.io/v2\nkind: X";
const xrdSpec = { type: "object", required: ["organization"] };

function enoent(): Error {
  return Object.assign(new Error("spawn ENOENT"), { code: "ENOENT" });
}

function fakeRunner(
  missing?: "helm" | "yq",
  yqStdout = JSON.stringify(xrdSpec),
) {
  const run = vi.fn(async (command: string) => {
    if (command === missing) {
      throw enoent();
    }
    return {
      stdout: command === "helm" ? chartText : yqStdout,
      stderr: "",
      code: 0,
    };
  });
  return { run, runner: { run } as unknown as Runner };
}

function input(
  runner: Runner,
  extra: Partial<ServiceSchemaInput> = {},
): ServiceSchemaInput {
  return {
    root: "/repo",
    runner,
    yqVersion: "4.54.2",
    helmVersion: "4.3.1",
    ...extra,
  };
}

test("the ServiceRelease schema is read from the catalog", async () => {
  vi.mocked(readFile).mockResolvedValue(JSON.stringify(xrdSpec) as never);
  expect(await serviceReleaseSchema("/repo")).toEqual(xrdSpec);
  expect(readFile).toHaveBeenCalledWith(
    "/repo/infra/catalog/schemas/service-release.schema.json",
    "utf8",
  );
});

test("with service-slo-field off, the schema is read from the Service XRD template file, and helm does not run", async () => {
  vi.mocked(readFile).mockResolvedValue(templateText as never);
  const { run, runner } = fakeRunner();
  expect(await serviceSpecSchema(input(runner))).toEqual(xrdSpec);
  expect(readFile).toHaveBeenCalledWith(
    "/repo/infra/charts/platform-apis/templates/service-xrd.yaml",
    "utf8",
  );
  expect(run).not.toHaveBeenCalledWith(
    "helm",
    expect.anything(),
    expect.anything(),
  );
});

test("with service-slo-field off, yq reads the template text it was given", async () => {
  vi.mocked(readFile).mockResolvedValue(templateText as never);
  const { run, runner } = fakeRunner();
  await serviceSpecSchema(input(runner));
  expect(run).toHaveBeenCalledWith(
    "yq",
    expect.arrayContaining(["--output-format=json"]),
    expect.objectContaining({ input: templateText }),
  );
});

test("with service-slo-field on, the schema is rendered by helm from the platform-apis chart with the flag set on", async () => {
  const { run, runner } = fakeRunner();
  expect(await serviceSpecSchema(input(runner, { sloFieldOn: true }))).toEqual(
    xrdSpec,
  );
  expect(run).toHaveBeenCalledWith(
    "helm",
    expect.arrayContaining([
      "/repo/infra/charts/platform-apis",
      "--show-only",
      "templates/service-xrd.yaml",
      "features.service-slo-field=true",
    ]),
    expect.objectContaining({ cwd: "/repo" }),
  );
  expect(run).toHaveBeenCalledWith(
    "yq",
    expect.arrayContaining(["--output-format=json"]),
    expect.objectContaining({ input: chartText }),
  );
});

test("with service-slo-field on, a missing helm names the pinned version and the mise command that installs it", async () => {
  const { runner } = fakeRunner("helm");
  await expect(
    serviceSpecSchema(input(runner, { sloFieldOn: true })),
  ).rejects.toThrow("install helm 4.3.1 with mise (mise install helm@4.3.1)");
});

test("a missing yq names the pinned version and the mise command that installs it", async () => {
  vi.mocked(readFile).mockResolvedValue(templateText as never);
  const { runner } = fakeRunner("yq");
  await expect(serviceSpecSchema(input(runner))).rejects.toThrow(
    "install yq 4.54.2 with mise (mise install yq@4.54.2)",
  );
});

test("a Service XRD with no v1alpha1 spec schema is refused by name", async () => {
  vi.mocked(readFile).mockResolvedValue(templateText as never);
  const { runner } = fakeRunner(undefined, "null");
  await expect(serviceSpecSchema(input(runner))).rejects.toThrow(
    "has no v1alpha1 spec schema",
  );
});
