import { beforeEach, expect, test, vi } from "vitest";
import { externalDnsSecretVersionArgs } from "../config/index.js";
import { helmReleaseArgs, helmRuntimeArgs } from "./fingerprint.js";
import { helmUpgradeArgs } from "./helm.js";
import { fakeComponent, fakeRepository } from "./platform-support.js";

vi.mock("../config/index.js", () => ({
  absolute: vi.fn(),
  externalDnsSecretVersionArgs: vi.fn(),
}));
vi.mock("./helm.js", () => ({
  helmUpgradeArgs: vi.fn(),
}));
vi.mock("./helm-values-input.js", () => ({
  helmValuesInput: vi.fn(),
}));

const repository = fakeRepository();
const kindLocal = fakeRepository({
  name: "local",
  provider: "k3d",
  kubeContext: "k3d-kore-local",
  k3d: { clusterName: "kore-local" },
});
const nonprod = fakeRepository({
  name: "nonprod",
  provider: "managed",
  kubeContext: "nonprod",
});
const externalDns = fakeComponent({ name: "external-dns" });
const marker = [
  "--set-string",
  "podAnnotations.platform\\.kore\\.dev/secret-version=0123456789abcdef",
];

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(helmUpgradeArgs).mockReturnValue(["upgrade", "external-dns"]);
  vi.mocked(externalDnsSecretVersionArgs).mockReturnValue(marker);
});

test("a live token version is the one argument the runtime adds, from the config that owns the marker", () => {
  expect(
    helmRuntimeArgs(externalDns, { secretVersion: "0123456789abcdef" }),
  ).toEqual(marker);
  expect(externalDnsSecretVersionArgs).toHaveBeenCalledWith(
    "external-dns",
    "0123456789abcdef",
  );
});

test("with no live value, the runtime adds no argument and reads nothing", () => {
  expect(helmRuntimeArgs(externalDns, {})).toEqual([]);
  expect(externalDnsSecretVersionArgs).not.toHaveBeenCalled();
});

test("a release is upgraded with the repository's arguments, then the live token version as its marker", () => {
  expect(
    helmReleaseArgs(repository, externalDns, {
      secretVersion: "0123456789abcdef",
    }),
  ).toEqual(["upgrade", "external-dns", ...marker]);
  expect(helmUpgradeArgs).toHaveBeenCalledWith(repository, externalDns);
});

test("a release with no live value is upgraded with the repository's arguments alone, as before the flag", () => {
  expect(helmReleaseArgs(repository, externalDns)).toEqual([
    "upgrade",
    "external-dns",
  ]);
  expect(externalDnsSecretVersionArgs).not.toHaveBeenCalled();
});

test("on kore-local the two substrate releases carry no rollback, so a failed upgrade cannot return to an opened revision", () => {
  for (const name of ["kore-agent-substrate", "kore-agent-runtime"]) {
    vi.mocked(helmUpgradeArgs).mockReturnValue([
      "upgrade",
      name,
      "--rollback-on-failure",
    ]);
    expect(helmReleaseArgs(kindLocal, fakeComponent({ name }))).toEqual([
      "upgrade",
      name,
    ]);
  }
});

test("on kore-nonprod the two substrate releases keep --rollback-on-failure, and their desired fingerprint is unchanged", () => {
  for (const name of ["kore-agent-substrate", "kore-agent-runtime"]) {
    vi.mocked(helmUpgradeArgs).mockReturnValue([
      "upgrade",
      name,
      "--rollback-on-failure",
    ]);
    expect(helmReleaseArgs(nonprod, fakeComponent({ name }))).toEqual([
      "upgrade",
      name,
      "--rollback-on-failure",
    ]);
  }
});

test("another release keeps --rollback-on-failure", () => {
  vi.mocked(helmUpgradeArgs).mockReturnValue([
    "upgrade",
    "external-dns",
    "--rollback-on-failure",
  ]);
  expect(helmReleaseArgs(repository, externalDns)).toEqual([
    "upgrade",
    "external-dns",
    "--rollback-on-failure",
  ]);
});

test("a setup version is one more argument, so that a new actor template changes the release", () => {
  expect(
    helmRuntimeArgs(fakeComponent({ name: "kore-agent-runtime" }), {
      setupVersion: "0123456789abcdef",
    }),
  ).toEqual(["--set-string", "substrateSetupVersion=0123456789abcdef"]);
});

test("an API address version is one more argument, so that a new address upgrades the release", () => {
  expect(
    helmRuntimeArgs(fakeComponent({ name: "kore-agent-runtime" }), {
      apiAddressVersion: "0123456789abcdef",
    }),
  ).toEqual(["--set-string", "kubernetesApiAddressVersion=0123456789abcdef"]);
});
