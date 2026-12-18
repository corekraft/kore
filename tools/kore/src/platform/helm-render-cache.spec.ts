import { expect, test, beforeEach, afterEach } from "vitest";
import { mkdtempSync, writeFileSync, rmSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { helmTemplateArgs } from "./helm.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

let tempDir: string;

beforeEach(() => {
  tempDir = mkdtempSync(join("/tmp", "helm-cache-test-"));
});

afterEach(() => {
  rmSync(tempDir, { recursive: true, force: true });
});

function setupRepository(root: string = "/repo") {
  return {
    ...fakeRepository({}, root),
    catalog: { components: [fakeComponent()] },
    versions: {
      tools: {},
      kubernetes: "1.28",
      components: { reference: "1.2.3" },
      images: {},
    },
  } as ReturnType<typeof fakeRepository>;
}

function writeLockFile(
  root: string,
  charts: Array<{
    component: string;
    chart: string;
    repository: string;
    version: string;
    sha256: string;
  }>,
) {
  const catalogDir = join(root, "infra", "catalog");
  mkdirSync(catalogDir, { recursive: true });
  const lockPath = join(catalogDir, "chart-cache.lock.json");
  writeFileSync(lockPath, JSON.stringify({ charts }));
  return lockPath;
}

function writeArchiveFile(cacheDir: string, name: string) {
  const archivePath = join(cacheDir, name);
  writeFileSync(archivePath, Buffer.from("fake archive content"));
  return archivePath;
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

test("with a chart-cache option, a third-party chart from the cache is templated from the archive path, not the repository", () => {
  writeLockFile(tempDir, [
    {
      component: "reference",
      chart: "reference",
      repository: "https://charts.example",
      version: "1.2.3",
      sha256:
        "01df01db0318a532168387413f1310a5f1c2810f1d1156b600e451dbb4dd60ab",
    },
  ]);
  writeArchiveFile(tempDir, "reference-1.2.3.tgz");
  const repository = setupRepository(tempDir);
  const component = fakeComponent({
    name: "reference",
    repository: "https://charts.example",
    chart: "reference",
  });
  const args = helmTemplateArgs(repository, component, false, {
    chartCache: tempDir,
  });
  expect(args).toContain(join(tempDir, "reference-1.2.3.tgz"));
  expect(args).not.toContain("--repo");
  expect(args).not.toContain("https://charts.example");
});

test("with a chart-cache option, a component not in the lock throws with an actionable error", () => {
  writeLockFile(tempDir, []);
  const repository = setupRepository(tempDir);
  const component = fakeComponent({ name: "unknown" });
  expect(() =>
    helmTemplateArgs(repository, component, false, { chartCache: tempDir }),
  ).toThrow(/unknown is not in.*chart-cache.lock.json/);
});

test("with a chart-cache option, a component with a missing archive throws with an actionable error naming the file and fix", () => {
  writeLockFile(tempDir, [
    {
      component: "reference",
      chart: "reference",
      repository: "https://charts.example",
      version: "1.2.3",
      sha256: "f75f4a3c5b97e70e9af1a4a53b3d2b2e7c2c1f8b8d8d7d6d5d4d3d2d1d0d",
    },
  ]);
  const repository = setupRepository(tempDir);
  const component = fakeComponent({
    name: "reference",
    repository: "https://charts.example",
    chart: "reference",
  });
  expect(() =>
    helmTemplateArgs(repository, component, false, { chartCache: tempDir }),
  ).toThrow(/not in the chart cache/);
});
