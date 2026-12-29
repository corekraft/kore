import { beforeEach, expect, test, vi } from "vitest";
import { prepareAppImageCopy } from "./app-image-copy-data.js";
import {
  appImageTargetRepository,
  copyAppImageComponent,
} from "./app-image-component-copy.js";
import { checkAppImageCopy } from "./app-image-copy-check.js";
import { copyAppImageService } from "./app-image-copy.js";
import type { AppImageService } from "./app-image-lock.js";
import { ghcrLogin, withCopyEnvironment } from "./image-copy-env.js";
import { fakeRepository, fakeRunner } from "./images-support.js";
import { ensureRegistryForward } from "./registry.js";
import { loadRegistryCredential } from "./registry-auth.js";
import { loadRegistryCa } from "./registry-tls.js";

vi.mock("./app-image-copy-data.js");
vi.mock("./registry.js");
vi.mock("./registry-auth.js");
vi.mock("./registry-tls.js");
vi.mock("./image-copy-env.js");
vi.mock("./app-image-component-copy.js");
vi.mock("./app-image-copy-check.js");

const entry: AppImageService = {
  commit: "0123456789abcdef0123456789abcdef01234567",
  components: {
    frontend: {
      repository: "ghcr.io/corekraft/board/ui",
      digest: `sha256:${"a".repeat(64)}`,
    },
    bff: {
      repository: "ghcr.io/corekraft/board/api",
      digest: `sha256:${"b".repeat(64)}`,
    },
  },
};

const push = { username: "push-user", password: "push-password" };
const ghcr = { username: "ghcr-user", token: "ghcr-token" };
const env = { KORE: "test" };
const data = {
  entry,
  source: "github.com/corekraft/board",
  subjects: ["subject"],
  references: { frontend: "registry/ui", bff: "registry/api" },
};
const { runner, run } = fakeRunner();
const repository = fakeRepository();

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(prepareAppImageCopy).mockResolvedValue(data);
  vi.mocked(ensureRegistryForward).mockResolvedValue(undefined);
  vi.mocked(loadRegistryCredential).mockResolvedValue(push);
  vi.mocked(loadRegistryCa).mockResolvedValue("ca");
  vi.mocked(ghcrLogin).mockResolvedValue(ghcr);
  vi.mocked(withCopyEnvironment).mockImplementation(
    async (_credentials, _ca, _roots, action) =>
      await action({ env, caFile: "ca.crt" }),
  );
  vi.mocked(copyAppImageComponent)
    .mockResolvedValueOnce(true)
    .mockResolvedValueOnce(false);
  vi.mocked(appImageTargetRepository).mockImplementation(
    (source: string) => `mirror/${source}`,
  );
  vi.mocked(checkAppImageCopy).mockResolvedValue(undefined);
});

test("the copy result names the service and each component with its reference and copied state", async () => {
  const result = await copyAppImageService(repository, runner, "board");

  expect(result).toEqual({
    service: "board",
    images: [
      { component: "frontend", reference: "registry/ui", copied: true },
      { component: "bff", reference: "registry/api", copied: false },
    ],
  });
});

test("the copy of a service with only a bff component copies only the bff, and checks the copy of only the bff", async () => {
  const bffOnly: AppImageService = {
    commit: entry.commit,
    components: { bff: entry.components.bff },
  };
  vi.mocked(prepareAppImageCopy).mockResolvedValue({
    ...data,
    entry: bffOnly,
    references: { bff: "registry/api" },
  });
  vi.mocked(copyAppImageComponent).mockReset().mockResolvedValue(true);

  const result = await copyAppImageService(repository, runner, "board");

  expect(result.images).toEqual([
    { component: "bff", reference: "registry/api", copied: true },
  ]);
  expect(copyAppImageComponent).toHaveBeenCalledTimes(1);
  expect(checkAppImageCopy).toHaveBeenCalledWith(
    runner,
    "board",
    {
      commit: entry.commit,
      components: {
        bff: {
          repository: `mirror/${entry.components.bff.repository}`,
          digest: entry.components.bff.digest,
        },
      },
    },
    { source: data.source, subjects: data.subjects },
    { env, caFile: "ca.crt" },
  );
});

test("the copy passes the locked frontend and then the bff component to the component copy with the copy environment", async () => {
  await copyAppImageService(repository, runner, "board");

  expect(copyAppImageComponent).toHaveBeenNthCalledWith(
    1,
    runner,
    "frontend",
    entry.components.frontend,
    env,
  );
  expect(copyAppImageComponent).toHaveBeenNthCalledWith(
    2,
    runner,
    "bff",
    entry.components.bff,
    env,
  );
});

test("the copy reads the push credential for the registry", async () => {
  await copyAppImageService(repository, runner, "board");

  expect(loadRegistryCredential).toHaveBeenCalledWith(
    repository,
    runner,
    "push",
  );
});

test("the copy runs inside the copy environment built from the GHCR login, the push credential and the CA", async () => {
  await copyAppImageService(repository, runner, "board");

  expect(withCopyEnvironment).toHaveBeenCalledWith(
    { ghcr, push },
    "ca",
    undefined,
    expect.any(Function),
  );
});

test("the check gets the copied entry with the mirror repositories, the source and the subjects, and the copy environment", async () => {
  await copyAppImageService(repository, runner, "board");

  expect(checkAppImageCopy).toHaveBeenCalledWith(
    runner,
    "board",
    {
      ...entry,
      components: {
        frontend: {
          ...entry.components.frontend,
          repository: "mirror/ghcr.io/corekraft/board/ui",
        },
        bff: {
          ...entry.components.bff,
          repository: "mirror/ghcr.io/corekraft/board/api",
        },
      },
    },
    { source: data.source, subjects: data.subjects },
    { env, caFile: "ca.crt" },
  );
});

test("the copy stops before any registry call when the data for the copy is refused", async () => {
  const refusal = new Error("the flag is off");
  vi.mocked(prepareAppImageCopy).mockRejectedValue(refusal);

  await expect(copyAppImageService(repository, runner, "board")).rejects.toBe(
    refusal,
  );
  expect(ensureRegistryForward).not.toHaveBeenCalled();
});

test("a forward that does not start is refused with the context to check and the first error as the cause", async () => {
  const first = new Error("connection refused");
  vi.mocked(ensureRegistryForward).mockRejectedValue(first);

  await expect(
    copyAppImageService(repository, runner, "board"),
  ).rejects.toMatchObject({
    message:
      "connection refused The forward to 127.0.0.1:30500 did not start in the context k3d-kore-local. To check: kubectl --context k3d-kore-local --namespace kore-registry get pods",
    cause: first,
  });
});

test("a check that fails is refused with the same error", async () => {
  const refusal = new Error("the copy did not pass the check");
  vi.mocked(checkAppImageCopy).mockRejectedValue(refusal);

  await expect(copyAppImageService(repository, runner, "board")).rejects.toBe(
    refusal,
  );
});

test("the copy makes no direct command call on the runner", async () => {
  await copyAppImageService(repository, runner, "board");

  expect(run).not.toHaveBeenCalled();
});
