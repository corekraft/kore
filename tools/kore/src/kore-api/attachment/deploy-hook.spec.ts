import { beforeEach, expect, test, vi } from "vitest";
import { unwiredAdapter } from "./adapter-for.js";
import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import { attachmentDeps, runAttachmentDeployStep } from "./deploy-hook.js";
import { runAttachStep } from "./deploy-step.js";
import type { ReleaseFileReader } from "./release-file.js";
import type { AttachmentRequest, RequestReader } from "./request-reader.js";
import { fileServiceFiles } from "./service-files.js";
import { memoryStore } from "./store.js";

vi.mock("./deploy-step.js");
vi.mock("./request-reader.js");
vi.mock("./service-files.js");

const prodFlags: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
};

const stagingFlags: AttachmentRequest = {
  ...prodFlags,
  environment: "staging",
};

const RELEASE_DIGEST = "sha256:release";

const baseUrl = "https://kore.test";

const knownDomains = ["factory", "kore-api", "undercurrent"];

function stubReader(requests: AttachmentRequest[]): RequestReader {
  return { read: vi.fn(async () => requests) };
}

function stubAdapter(): ProductAdapter {
  return {
    attach: vi.fn(async () => ({ kind: "accepted" }) as const),
    withdraw: vi.fn(async () => {}),
  };
}

function releaseReader(): ReleaseFileReader {
  return { read: vi.fn(async () => undefined) };
}

beforeEach(() => {
  vi.clearAllMocks();
});

test("returns the decision of the attach step, with its reason and next step", async () => {
  const stop = {
    kind: "stop",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  } as const;
  vi.mocked(runAttachStep).mockResolvedValue(stop);

  const decision = await runAttachmentDeployStep("orders", "prod", {
    reader: stubReader([prodFlags]),
    adapterFor: () => stubAdapter(),
    store: memoryStore(),
    enabled: true,
    knownDomains,
  });

  expect(decision).toEqual(stop);
});

test("reads nothing and proceeds when the attachment flag is off", async () => {
  const read = vi.fn(async () => [prodFlags]);

  const decision = await runAttachmentDeployStep("orders", "prod", {
    reader: { read },
    adapterFor: () => stubAdapter(),
    store: memoryStore(),
    enabled: false,
    knownDomains,
  });

  expect(read).not.toHaveBeenCalled();
  expect(runAttachStep).not.toHaveBeenCalled();
  expect(decision).toEqual({ kind: "proceed" });
});

test("asks the attach step only the requests of the named environment, with the known domains", async () => {
  const adapterFor = () => stubAdapter();
  const store = memoryStore();
  vi.mocked(runAttachStep).mockResolvedValue({ kind: "proceed" });

  await runAttachmentDeployStep("orders", "prod", {
    reader: stubReader([prodFlags, stagingFlags]),
    adapterFor,
    store,
    enabled: true,
    knownDomains,
  });

  expect(runAttachStep).toHaveBeenCalledTimes(1);
  expect(runAttachStep).toHaveBeenCalledWith(
    [prodFlags],
    adapterFor,
    store,
    true,
    knownDomains,
  );
});

test("answers unreachable with the product's cause and a next step when no transport exists", async () => {
  const answer = await unwiredAdapter.attach(prodFlags);

  expect(answer).toEqual({
    kind: "unreachable",
    cause: expect.stringContaining("flags"),
    nextStep: expect.stringContaining("flags"),
  });
});

test("refuses a withdraw as unreachable, because no transport exists", async () => {
  await expect(unwiredAdapter.withdraw(prodFlags)).rejects.toBeInstanceOf(
    AdapterUnreachable,
  );
});

test("the service files are read from the root, against the release and its digest", () => {
  const releases = releaseReader();

  attachmentDeps({
    root: "/repo",
    enabled: true,
    store: memoryStore(),
    releases,
    digest: RELEASE_DIGEST,
    knownDomains,
  });

  expect(fileServiceFiles).toHaveBeenCalledWith(
    "/repo",
    releases,
    RELEASE_DIGEST,
  );
});

test("the deps carry the store they are given, with no store of their own", () => {
  const store = memoryStore();

  const deps = attachmentDeps({
    root: "/repo",
    enabled: true,
    store,
    releases: releaseReader(),
    digest: RELEASE_DIGEST,
    knownDomains,
  });

  expect(deps.store).toBe(store);
  expect(deps.enabled).toBe(true);
});

test("keeps the unwired adapter for every product when no endpoints are given", () => {
  const deps = attachmentDeps({
    root: "/repo",
    enabled: true,
    store: memoryStore(),
    releases: releaseReader(),
    digest: RELEASE_DIGEST,
    knownDomains,
  });

  expect(deps.adapterFor("undercurrent")).toBe(unwiredAdapter);
  expect(deps.adapterFor("flags")).toBe(unwiredAdapter);
});

test("builds the product adapters from the endpoints it is given, and leaves a product with no endpoint unwired", () => {
  const deps = attachmentDeps({
    root: "/repo",
    enabled: true,
    store: memoryStore(),
    releases: releaseReader(),
    digest: RELEASE_DIGEST,
    knownDomains,
    endpoints: {
      undercurrent: {
        baseUrl,
        path: "/v1/attachments",
        token: () => "kore-deploy-fake",
      },
    },
  });

  expect(deps.adapterFor("undercurrent")).not.toBe(unwiredAdapter);
  expect(deps.adapterFor("flags")).toBe(unwiredAdapter);
});

test("the deps carry the known domains they are given, for the attach step to check against", () => {
  const deps = attachmentDeps({
    root: "/repo",
    enabled: true,
    store: memoryStore(),
    releases: releaseReader(),
    digest: RELEASE_DIGEST,
    knownDomains,
  });

  expect(deps.knownDomains).toEqual(knownDomains);
});
