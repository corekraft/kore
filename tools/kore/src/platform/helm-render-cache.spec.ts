import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, expect, test } from "vitest";
import { helmTemplateArgs } from "./helm.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

const archiveBytes = Buffer.from("fake archive content");
const archiveSha = createHash("sha256").update(archiveBytes).digest("hex");
const thirdParty = {
  name: "reference",
  chart: "reference",
  repository: "https://charts.example",
};
const lockEntry = {
  component: "reference",
  chart: "reference",
  repository: "https://charts.example",
  version: "1.2.3",
  sha256: archiveSha,
};

let cacheDir: string;

beforeEach(() => {
  cacheDir = mkdtempSync(join(tmpdir(), "helm-render-cache-"));
});

afterEach(() => {
  rmSync(cacheDir, { recursive: true, force: true });
});

function repository(lockCharts: unknown[] = [lockEntry]) {
  const catalogDir = join(cacheDir, "infra", "catalog");
  mkdirSync(catalogDir, { recursive: true });
  writeFileSync(
    join(catalogDir, "chart-cache.lock.json"),
    JSON.stringify({ charts: lockCharts }),
  );
  return {
    ...fakeRepository({}, cacheDir),
    versions: { components: {} },
  } as ReturnType<typeof fakeRepository>;
}

function writeArchive() {
  writeFileSync(join(cacheDir, "reference-1.2.3.tgz"), archiveBytes);
}

test("without a chart-cache option, a repository chart is templated with --repo, as before the cache", () => {
  expect(
    helmTemplateArgs(repository(), fakeComponent(thirdParty), false, {}),
  ).toEqual([
    "template",
    "reference",
    "reference",
    "--namespace",
    "reference",
    "--include-crds",
    "--repo",
    "https://charts.example",
  ]);
});

test("without a chart-cache option, an OCI chart is templated from its repository URL with no --repo", () => {
  expect(helmTemplateArgs(repository(), fakeComponent(), false, {})).toEqual([
    "template",
    "reference",
    "oci://registry.example/charts",
    "--namespace",
    "reference",
    "--include-crds",
  ]);
});

test("with a chart-cache option, a repository chart is templated from its verified archive with no --repo", () => {
  writeArchive();
  expect(
    helmTemplateArgs(repository(), fakeComponent(thirdParty), false, {
      chartCache: cacheDir,
    }),
  ).toEqual([
    "template",
    "reference",
    join(cacheDir, "reference-1.2.3.tgz"),
    "--namespace",
    "reference",
    "--include-crds",
  ]);
});

test("with a chart-cache option, an archive whose sha256 differs names the file and the pull command that fixes it", () => {
  writeFileSync(join(cacheDir, "reference-1.2.3.tgz"), "tampered bytes");
  expect(() =>
    helmTemplateArgs(repository(), fakeComponent(thirdParty), false, {
      chartCache: cacheDir,
    }),
  ).toThrow(
    new RegExp(
      `The archive ${join(cacheDir, "reference-1.2.3.tgz")} of reference 1.2.3 has sha256 .* Pull the chart again with \`helm pull reference --repo https://charts.example --version 1.2.3`,
    ),
  );
});

test("with a chart-cache option, a missing archive names the pull command that writes it to the cache", () => {
  expect(() =>
    helmTemplateArgs(repository(), fakeComponent(thirdParty), false, {
      chartCache: cacheDir,
    }),
  ).toThrow(
    `The chart reference 1.2.3 is not in the chart cache ${cacheDir}. Run \`helm pull reference --repo https://charts.example --version 1.2.3 --destination ${cacheDir}\` to write it there.`,
  );
});
