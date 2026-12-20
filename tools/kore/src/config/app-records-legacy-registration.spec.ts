import { readdir, readFile } from "node:fs/promises";
import { basename } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import type { Runner } from "../runtime/index.js";
import { immutabilityReport } from "./app-record-base.js";
import {
  componentCrossErrors,
  duplicateNameErrors,
  rejectedDigestErrors,
  releaseFileErrors,
  specFileErrors,
} from "./app-record-rules.js";
import { checkAppRecords } from "./app-records.js";
import {
  registrationManifest,
  registrationPaths,
} from "./service-registrations.js";
import { serviceReleaseSchema, serviceSpecSchema } from "./service-schema.js";
import { parseRecord } from "./yaml-record.js";

vi.mock("node:fs/promises");
vi.mock("./app-record-base.js");
vi.mock("./app-record-rules.js");
vi.mock("./hostname-check.js");
vi.mock("./service-registrations.js");
vi.mock("./service-schema.js");

const root = "/repo";
const dir = `${root}/infra/environments/local/services`;
const releaseFile = "infra/environments/local/services/leads.release.json";
const registrationFile = "infra/services/leads.yaml";
const runner: Runner = { run: vi.fn() };

const release = JSON.stringify({
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "ServiceRelease",
  metadata: { name: "leads" },
  spec: { commit: "a".repeat(40), components: {} },
});

const registration = (environments: string[]): string =>
  JSON.stringify({
    spec: { environments, components: { frontend: {}, bff: {} } },
  });

let files: Record<string, string> = {};

const pathKey = (path: unknown): string =>
  typeof path === "string" ? path : "";

function enoent(): Error {
  return Object.assign(new Error("ENOENT"), { code: "ENOENT" });
}

function check(suborgTenancyOn: boolean) {
  return checkAppRecords({
    root,
    environment: "local",
    runner,
    yqVersion: "4.54.2",
    helmVersion: "4.3.1",
    suborgTenancyOn,
  });
}

beforeEach(() => {
  files = {
    [`${dir}/leads.release.json`]: release,
    [`${root}/${registrationFile}`]: registration(["local"]),
  };
  vi.mocked(readdir).mockImplementation(async (path) => {
    const names = Object.keys(files)
      .filter((file) => file.startsWith(`${pathKey(path)}/`))
      .map((file) => basename(file));
    if (names.length === 0) {
      throw enoent();
    }
    return names as never;
  });
  vi.mocked(readFile).mockImplementation(async (path) => {
    const text = files[pathKey(path)];
    if (text === undefined) {
      throw enoent();
    }
    return text as never;
  });
  vi.mocked(serviceSpecSchema).mockResolvedValue({});
  vi.mocked(serviceReleaseSchema).mockResolvedValue({});
  vi.mocked(specFileErrors).mockReturnValue([]);
  vi.mocked(releaseFileErrors).mockReturnValue([]);
  vi.mocked(componentCrossErrors).mockReturnValue([]);
  vi.mocked(rejectedDigestErrors).mockReturnValue([]);
  vi.mocked(duplicateNameErrors).mockReturnValue([]);
  vi.mocked(immutabilityReport).mockResolvedValue({ errors: [], warnings: [] });
  vi.mocked(registrationPaths).mockResolvedValue(
    new Map([["leads", registrationFile]]),
  );
  vi.mocked(registrationManifest).mockImplementation(async (base, relative) =>
    parseRecord(
      relative,
      (await readFile(`${base}/${relative}`, "utf8")) as string,
    ),
  );
});

test("a release file with no spec file passes when the legacy registration names its environment, while suborg-tenancy is off", async () => {
  expect(await check(false)).toEqual({ errors: [], warnings: [] });
});

test("a release file whose legacy registration does not name its environment fails and names the environment", async () => {
  files[`${root}/${registrationFile}`] = registration(["vps"]);
  expect((await check(false)).errors).toEqual([
    `${releaseFile}: the legacy registration ${registrationFile} does not name the environment local in spec.environments; add local there, or add the spec file leads.json beside the release file in infra/environments/local/services`,
  ]);
});

test("the release components are compared with the components of the legacy registration", async () => {
  await check(false);
  expect(componentCrossErrors).toHaveBeenCalledWith({
    releaseFile,
    specFile: registrationFile,
    release: {},
    spec: { frontend: {}, bff: {} },
  });
});

test("a component that the legacy registration lacks fails", async () => {
  vi.mocked(componentCrossErrors).mockReturnValue([
    `${releaseFile}: spec.components.worker is not declared in ${registrationFile}`,
  ]);
  expect((await check(false)).errors).toEqual([
    `${releaseFile}: spec.components.worker is not declared in ${registrationFile}`,
  ]);
});

test("with suborg-tenancy on, a release file with no spec file keeps the old error and reads no legacy registration", async () => {
  expect((await check(true)).errors).toEqual([
    `${releaseFile}: a release file needs its spec file leads.json beside it in infra/environments/local/services`,
  ]);
  expect(componentCrossErrors).not.toHaveBeenCalled();
});

test("a release file with no legacy registration of its name keeps the old error while suborg-tenancy is off", async () => {
  vi.mocked(registrationPaths).mockResolvedValue(new Map());
  expect((await check(false)).errors).toEqual([
    `${releaseFile}: a release file needs its spec file leads.json beside it in infra/environments/local/services`,
  ]);
});

const blockRegistration = (environment: string): string =>
  [
    "spec:",
    `  environments: ["${environment}"]`,
    "  components:",
    "    frontend: {}",
    "    bff: {}",
    "",
  ].join("\n");

test("the release components are compared with a legacy registration in block style, as with its JSON form", async () => {
  files[`${root}/${registrationFile}`] = blockRegistration("local");
  await check(false);
  expect(componentCrossErrors).toHaveBeenCalledWith({
    releaseFile,
    specFile: registrationFile,
    release: {},
    spec: { frontend: {}, bff: {} },
  });
});

test("a legacy registration in block style that names its environment joins the duplicate-name check", async () => {
  files[`${root}/${registrationFile}`] = blockRegistration("local");
  await check(false);
  expect(duplicateNameErrors).toHaveBeenCalledWith([
    { name: "leads", file: registrationFile },
  ]);
});

test("a legacy registration in block style that names another environment is left out of the duplicate-name check", async () => {
  files[`${root}/${registrationFile}`] = blockRegistration("vps");
  await check(false);
  expect(duplicateNameErrors).toHaveBeenCalledWith([]);
});

test("a legacy registration that is not valid YAML is named by its file in the release check", async () => {
  files[`${root}/${registrationFile}`] = "spec: [\n";
  await expect(check(false)).rejects.toThrow(registrationFile);
});

test("a legacy registration that is not valid YAML is named by its file in the duplicate-name check", async () => {
  files[`${root}/${registrationFile}`] = "spec: [\n";
  await expect(check(true)).rejects.toThrow(registrationFile);
});

test("a legacy registration joins the name check only for the environments it names", async () => {
  files[`${root}/infra/services/checkout.yaml`] = registration(["local"]);
  files[`${root}/infra/services/lobby.yaml`] = registration(["vps"]);
  vi.mocked(registrationPaths).mockResolvedValue(
    new Map([
      ["leads", registrationFile],
      ["checkout", "infra/services/checkout.yaml"],
      ["lobby", "infra/services/lobby.yaml"],
    ]),
  );
  await check(false);
  expect(duplicateNameErrors).toHaveBeenCalledWith([
    { name: "leads", file: registrationFile },
    { name: "checkout", file: "infra/services/checkout.yaml" },
  ]);
});
