import { createHash } from "node:crypto";
import { expect, test, vi } from "vitest";
import { chartArchiveTarget } from "./chart-archive.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

const bytes = Buffer.from("archive bytes");
const sha256 = createHash("sha256").update(bytes).digest("hex");
const path = "infra/catalog/charts/sealed-secrets-2.22.0.tgz";

const repository = fakeRepository();
const component = fakeComponent({
  name: "sealed-secrets",
  chart: "sealed-secrets",
  repository: "oci://registry-1.docker.io/bitnamicharts/sealed-secrets",
  archive: { path, sha256 },
});

function reading(content: Buffer | Error) {
  return vi.fn((_file: string) => {
    if (content instanceof Error) {
      throw content;
    }
    return content;
  });
}

test("a component with no archive is rendered from its registry", () => {
  const read = reading(bytes);
  const target = chartArchiveTarget(
    repository,
    fakeComponent(),
    "2.22.0",
    read,
  );
  expect(target).toBeUndefined();
  expect(read).not.toHaveBeenCalled();
});

test("a component whose archive matches its recorded sha256 renders from the archive in the repository", () => {
  const read = reading(bytes);
  expect(chartArchiveTarget(repository, component, "2.22.0", read)).toBe(
    `/repo/${path}`,
  );
  expect(read).toHaveBeenCalledWith(`/repo/${path}`);
});

test("an archive whose sha256 differs from the recorded one fails and names both hashes and the fix", () => {
  const other = Buffer.from("changed bytes");
  const actual = createHash("sha256").update(other).digest("hex");
  expect(() =>
    chartArchiveTarget(repository, component, "2.22.0", reading(other)),
  ).toThrow(
    `The archive ${path} of sealed-secrets 2.22.0 has sha256 ${actual}, but infra/catalog/components.yaml records ${sha256}. Restore the file with \`git checkout -- ${path}\`. For a deliberate upgrade, pull the chart again, check its OCI digest against infra/catalog/compatibility.md, and record the new sha256.`,
  );
});

test("a catalog version with no matching archive fails and names the archive to commit", () => {
  const read = reading(bytes);
  expect(() =>
    chartArchiveTarget(repository, component, "2.23.0", read),
  ).toThrow(
    `sealed-secrets is pinned to 2.23.0, but its archive ${path} is for another version. Run \`helm pull oci://registry-1.docker.io/bitnamicharts/sealed-secrets --version 2.23.0 --destination infra/catalog/charts\`, commit infra/catalog/charts/sealed-secrets-2.23.0.tgz, and set archive.path and archive.sha256 in infra/catalog/components.yaml.`,
  );
  expect(read).not.toHaveBeenCalled();
});

test("an archive file that is missing fails and names the command that pulls it", () => {
  const missing = Object.assign(new Error("no such file"), { code: "ENOENT" });
  expect(() =>
    chartArchiveTarget(repository, component, "2.22.0", reading(missing)),
  ).toThrow(
    `The archive ${path} of sealed-secrets 2.22.0 is not in the repository. Run \`helm pull oci://registry-1.docker.io/bitnamicharts/sealed-secrets --version 2.22.0 --destination infra/catalog/charts\` and commit the file.`,
  );
});

test("a read failure other than a missing file is not hidden", () => {
  expect(() =>
    chartArchiveTarget(
      repository,
      component,
      "2.22.0",
      reading(new Error("EACCES: permission denied")),
    ),
  ).toThrow("EACCES: permission denied");
});

test("an archive with no pinned version fails rather than rendering an unknown chart", () => {
  expect(() =>
    chartArchiveTarget(repository, component, undefined, reading(bytes)),
  ).toThrow(
    "sealed-secrets names an archive but has no pinned version. Set its version in infra/catalog/versions.yaml.",
  );
});
