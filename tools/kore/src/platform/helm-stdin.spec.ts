import { beforeEach, expect, test, vi } from "vitest";
import { absolute, componentValues } from "../config/index.js";
import { helmTemplateArgs } from "./helm.js";
import { helmValuesInput } from "./helm-values-input.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js", () => ({
  absolute: vi.fn(),
  componentValues: vi.fn(),
  componentVersion: vi.fn(),
  databaseBackupsDeliveryArgs: vi.fn(() => []),
  sealedSecretDeliveryArgs: vi.fn(() => []),
  databaseRoutesDeliveryArgs: vi.fn(() => []),
  registryConsumers: [],
}));
vi.mock("./helm-trailing-args.js", () => ({ trailingArgs: () => [] }));
vi.mock("./patches.js");

beforeEach(() => {
  vi.mocked(absolute).mockImplementation((_repository, path) => path);
  vi.mocked(componentValues).mockReturnValue(["infra/values/a.yaml"]);
});

test("stdin values are the first values file, so every repository values file overrides them", () => {
  const args = helmTemplateArgs(fakeRepository(), fakeComponent(), true);

  expect(args.slice(5, 10)).toEqual([
    "--include-crds",
    "--values",
    "-",
    "--values",
    "infra/values/a.yaml",
  ]);
});

test("a template without stdin values has no stdin values file", () => {
  const args = helmTemplateArgs(fakeRepository(), fakeComponent());

  expect(args).not.toContain("-");
});

test("release values on stdin come after every repository values file, and combine with the throwaway-password stdin values", () => {
  const releaseValues = { "kore-local-tls": ["gateway:\n  port: 8443\n"] };
  const repository = {
    ...fakeRepository(),
    chartDelivery: {
      charts: {},
      namespaces: {},
      gatewayClassName: "istio",
      platformDomain: "kore.internal",
      platformHostname: "*.platform.kore.internal",
      releaseValues,
    },
  };
  const component = fakeComponent({ name: "kore-config-delivery" });
  const args = helmTemplateArgs(repository, component, true);
  expect(args.filter((arg) => arg === "-")).toHaveLength(1);
  expect(args.slice(-2)).toEqual(["--values", "-"]);
  expect(
    args.flatMap((arg, position) =>
      arg === "--values" ? [args[position + 1]] : [],
    ),
  ).toEqual(["infra/values/a.yaml", "-"]);
  expect(helmValuesInput(repository, component, "admin:\n  userKey: a\n")).toBe(
    `admin:\n  userKey: a\nreleaseValues: ${JSON.stringify(releaseValues)}\n`,
  );
});
