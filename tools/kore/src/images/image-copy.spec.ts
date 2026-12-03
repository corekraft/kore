import { beforeEach, expect, test, vi } from "vitest";
import type { Repository } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { copyImages } from "./image-copy.js";
import { featureEnabled, trustedSigners } from "../config/index.js";
import { ensureRegistryForward, tailnetForwardApplies } from "./registry.js";
import { loadRegistryCredential } from "./registry-auth.js";
import { loadRegistryCa } from "./registry-tls.js";
import {
  ghcrLogin,
  systemRootsFile,
  withCopyEnvironment,
} from "./image-copy-env.js";
import { releaseArtifacts } from "./image-copy-records.js";
import { copyAndVerify } from "./image-copy-run.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
  imageCopyFlag: "image-copy",
  trustedSigners: vi.fn(),
}));
vi.mock("./registry.js", () => ({
  ensureRegistryForward: vi.fn(),
  tailnetForwardApplies: vi.fn(),
}));
vi.mock("./registry-auth.js", () => ({ loadRegistryCredential: vi.fn() }));
vi.mock("./registry-tls.js", () => ({ loadRegistryCa: vi.fn() }));
vi.mock("./image-copy-env.js", () => ({
  ghcrLogin: vi.fn(),
  systemRootsFile: "/etc/ssl/certs/ca-certificates.crt",
  withCopyEnvironment: vi.fn(),
}));
vi.mock("./image-copy-records.js", () => ({ releaseArtifacts: vi.fn() }));
vi.mock("./image-copy-run.js", () => ({ copyAndVerify: vi.fn() }));

const repository = {
  root: "/repo",
  environment: { name: "vps" },
} as unknown as Repository;
const runner = { run: vi.fn() } as unknown as Runner;
const artifacts = [
  {
    repository: "corekraft/auth/frontend",
    digest: `sha256:${"a".repeat(64)}`,
    origin: "auth frontend",
  },
];
const result = { copied: ["c"], present: [], verified: [] };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(featureEnabled).mockReturnValue(true);
  vi.mocked(tailnetForwardApplies).mockReturnValue(true);
  vi.mocked(trustedSigners).mockReturnValue(["signer-a"]);
  vi.mocked(loadRegistryCa).mockResolvedValue("CA");
  vi.mocked(loadRegistryCredential).mockResolvedValue({
    username: "kore-push",
    password: "push-secret",
  });
  vi.mocked(ghcrLogin).mockResolvedValue({
    username: "kore-owner",
    token: "t",
  });
  vi.mocked(releaseArtifacts).mockResolvedValue(artifacts);
  vi.mocked(withCopyEnvironment).mockImplementation(
    async (_credentials, _ca, _roots, action) =>
      action({ env: { PATH: "/usr/bin" }, caFile: "/d/ca.crt" }),
  );
  vi.mocked(copyAndVerify).mockResolvedValue(result);
});

test("a host that is not Linux is refused before any command or secret is read", async () => {
  await expect(
    copyImages({ repository, runner, platform: "darwin" }),
  ).rejects.toThrow(
    "the image copy runs on Linux only (this host is darwin): run it from the controller, which is Linux",
  );
  expect(ensureRegistryForward).not.toHaveBeenCalled();
  expect(ghcrLogin).not.toHaveBeenCalled();
});

test("a copy with the image-copy flag off is refused before the forward starts, naming the flag and its activation", async () => {
  vi.mocked(featureEnabled).mockReturnValue(false);

  await expect(
    copyImages({ repository, runner, platform: "linux" }),
  ).rejects.toThrow(
    "the image copy is dark in vps: flag image-copy is off there. To fix: record the live-run outcome for the copy in vps, then run harness flag activate image-copy for vps (#1661).",
  );
  expect(ensureRegistryForward).not.toHaveBeenCalled();
});

test("a copy with the tailnet forward off is refused, naming the flag, before the forward starts", async () => {
  vi.mocked(tailnetForwardApplies).mockReturnValue(false);

  await expect(
    copyImages({ repository, runner, platform: "linux" }),
  ).rejects.toThrow(
    "the image copy reaches the vps registry only through its tailnet forward (ADR 0143), which is off for vps. To fix: record the live-run outcome for registry-tailnet-forward in vps, then run harness flag activate registry-tailnet-forward for vps.",
  );
  expect(ensureRegistryForward).not.toHaveBeenCalled();
});

test("a copy with no trusted signer is refused, since nothing copied could be verified", async () => {
  vi.mocked(trustedSigners).mockReturnValue([]);

  await expect(
    copyImages({ repository, runner, platform: "linux" }),
  ).rejects.toThrow(
    "environment vps trusts no image signer, so no copied digest could be verified. To fix: add a signer to the image policy's trusted subjects in infra/environments/vps/values/image-policy.yaml, then rerun the copy.",
  );
  expect(ensureRegistryForward).not.toHaveBeenCalled();
});

test("the copy starts the forward, reads the CA and push credential, logs in to GHCR, and copies in that environment with the main branch's revert targets", async () => {
  const dependencies = { report: () => undefined };

  await expect(
    copyImages({ repository, runner, platform: "linux", dependencies }),
  ).resolves.toBe(result);

  expect(ensureRegistryForward).toHaveBeenCalledWith(
    repository,
    runner,
    dependencies,
  );
  expect(loadRegistryCa).toHaveBeenCalledWith(repository, runner);
  expect(loadRegistryCredential).toHaveBeenCalledWith(
    repository,
    runner,
    "push",
  );
  expect(ghcrLogin).toHaveBeenCalledWith(runner);
  expect(releaseArtifacts).toHaveBeenCalledWith(runner, repository, "main");
  expect(withCopyEnvironment).toHaveBeenCalledWith(
    {
      ghcr: { username: "kore-owner", token: "t" },
      push: { username: "kore-push", password: "push-secret" },
    },
    "CA",
    systemRootsFile,
    expect.any(Function),
  );
  expect(copyAndVerify).toHaveBeenCalledWith(
    {
      runner,
      env: { PATH: "/usr/bin" },
      caFile: "/d/ca.crt",
      signers: ["signer-a"],
    },
    artifacts,
  );
});

test("a named branch and a named system trust bundle are used in place of the defaults", async () => {
  await copyImages({
    repository,
    runner,
    platform: "linux",
    ref: "release-branch",
    systemRoots: "/custom/roots.pem",
  });

  expect(releaseArtifacts).toHaveBeenCalledWith(
    runner,
    repository,
    "release-branch",
  );
  expect(withCopyEnvironment).toHaveBeenCalledWith(
    expect.anything(),
    "CA",
    "/custom/roots.pem",
    expect.any(Function),
  );
});
