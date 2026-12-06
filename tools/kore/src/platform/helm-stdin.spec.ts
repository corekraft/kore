import { beforeEach, expect, test, vi } from "vitest";
import { absolute, componentValues } from "../config/index.js";
import { helmTemplateArgs } from "./helm.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js", () => ({
  absolute: vi.fn(),
  componentValues: vi.fn(),
  componentVersion: vi.fn(),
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
