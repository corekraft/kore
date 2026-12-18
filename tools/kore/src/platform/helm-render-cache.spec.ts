import { expect, test, vi } from "vitest";
import { helmTemplateArgs } from "./helm.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    readFileSync: vi.fn((path, encoding) => {
      if (typeof path === "string" && path.includes("chart-cache.lock.json")) {
        return JSON.stringify({
          charts: [
            {
              component: "reference",
              chart: "reference",
              repository: "https://charts.example",
              version: "1.2.3",
              sha256: "dummy",
            },
          ],
        });
      }
      return actual.readFileSync(path, encoding);
    }),
  };
});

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

test("with a chart-cache option, a component not in the lock throws with an actionable error", () => {
  const repository = setupRepository();
  const component = fakeComponent({ name: "unknown" });
  expect(() =>
    helmTemplateArgs(repository, component, false, { chartCache: "/cache" }),
  ).toThrow(/unknown is not in.*chart-cache.lock.json/);
});

test("with a chart-cache option, a component with a missing archive throws with an actionable error", () => {
  const repository = setupRepository();
  expect(() =>
    helmTemplateArgs(repository, fakeComponent(), false, {
      chartCache: "/nonexistent",
    }),
  ).toThrow();
});
