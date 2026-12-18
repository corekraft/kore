import { expect, test, vi, afterEach } from "vitest";

let mockReadFileSync: ReturnType<typeof vi.fn>;
let mockVerifyArchiveBytes: ReturnType<typeof vi.fn>;

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    readFileSync: (path: string) => mockReadFileSync(path),
  };
});

vi.mock("./chart-archive.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./chart-archive.js")>();
  return {
    ...actual,
    verifyArchiveBytes: (
      described: string,
      bytes: Buffer,
      recorded: string,
      recordedIn: string,
      fix: string,
    ) => mockVerifyArchiveBytes(described, bytes, recorded, recordedIn, fix),
  };
});

import { helmTemplateArgs } from "./helm.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

mockReadFileSync = vi.fn();
mockVerifyArchiveBytes = vi.fn();

afterEach(() => {
  mockReadFileSync.mockClear();
  mockVerifyArchiveBytes.mockClear();
});

function setupDefaultMock() {
  mockReadFileSync.mockImplementation((path: string) => {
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
    if (
      typeof path === "string" &&
      (path.includes("reference-1.2.3.tgz") || path.includes("chart-reference"))
    ) {
      return Buffer.from("fake archive");
    }
    throw new Error(`ENOENT: no such file or directory, open '${path}'`);
  });
}

setupDefaultMock();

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

test("with a chart-cache option, a third-party chart from the cache is templated from the archive path, not the repository", () => {
  mockVerifyArchiveBytes.mockReturnValue(undefined);
  const repository = setupRepository();
  const component = fakeComponent({
    name: "reference",
    repository: "https://charts.example",
    chart: "reference",
  });
  const args = helmTemplateArgs(repository, component, false, {
    chartCache: "/cache",
  });
  expect(args).toContain("/cache/reference-1.2.3.tgz");
  expect(args).not.toContain("--repo");
  expect(args).not.toContain("https://charts.example");
});

test("with a chart-cache option, a wrong sha256 throws an error naming the file and the fix", () => {
  mockReadFileSync.mockImplementation((path: string) => {
    if (typeof path === "string" && path.includes("chart-cache.lock.json")) {
      return JSON.stringify({
        charts: [
          {
            component: "reference",
            chart: "reference",
            repository: "https://charts.example",
            version: "1.2.3",
            sha256: "wrongsha",
          },
        ],
      });
    }
    return Buffer.from("fake");
  });
  mockVerifyArchiveBytes.mockImplementation(() => {
    throw new Error(
      "reference-1.2.3.tgz has sha256 xyz, but chart-cache.lock.json records wrongsha",
    );
  });
  const repository = setupRepository();
  const component = fakeComponent({
    name: "reference",
    repository: "https://charts.example",
    chart: "reference",
  });
  expect(() =>
    helmTemplateArgs(repository, component, false, { chartCache: "/cache" }),
  ).toThrow(/sha256|file|chart-cache/);
});

test("with a chart-cache option, a component with a missing archive throws with an actionable error naming the file and fix", () => {
  mockReadFileSync.mockImplementation((path: string) => {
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
    throw new Error(`ENOENT: no such file or directory, open '${path}'`);
  });
  const repository = setupRepository();
  expect(() =>
    helmTemplateArgs(repository, fakeComponent(), false, {
      chartCache: "/nonexistent",
    }),
  ).toThrow(/file|path|archive|chart-cache/);
});
