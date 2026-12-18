import { expect, test } from "vitest";
import { helmTemplateArgs } from "./helm.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

function setupRepository() {
  return {
    ...fakeRepository({}, "/repo"),
    catalog: { components: [fakeComponent()] },
    versions: {
      tools: {},
      kubernetes: "1.28",
      components: { reference: "1.2.3" },
      images: {},
    },
  } as ReturnType<typeof fakeRepository>;
}

test("without a chart-cache option, an OCI chart is templated from its repository", () => {
  const repository = setupRepository();
  const args = helmTemplateArgs(repository, fakeComponent());
  expect(args).toContain("oci://registry.example/charts");
  expect(args).not.toContain("--repo");
});

test("without a chart-cache option, a chart from a repository is templated with --repo", () => {
  const repository = setupRepository();
  const component = fakeComponent({
    repository: "https://charts.example",
    chart: "reference",
  });
  const args = helmTemplateArgs(repository, component);
  expect(args).toContain("--repo");
  expect(args).toContain("https://charts.example");
});

test("with a chart-cache option, a third-party chart is not templated with --repo or oci://", () => {
  const repository = setupRepository();
  const component = fakeComponent({
    repository: "https://charts.example",
    chart: "reference",
  });
  const args = helmTemplateArgs(repository, component, false, {
    chartCache: "/cache",
  });
  expect(args).not.toContain("--repo");
  expect(args).not.toContain("https://charts.example");
});

test("with a chart-cache option, a local chart is still templated from its path", () => {
  const repository = setupRepository();
  const component = fakeComponent({
    kind: "local-chart",
    chart: "charts/reference",
  });
  const args = helmTemplateArgs(repository, component, false, {
    chartCache: "/cache",
  });
  expect(args).toContain("charts/reference");
});
