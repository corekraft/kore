import { beforeEach, expect, test, vi } from "vitest";
import type { LockedImage } from "../../images/index.js";
import type { Runner } from "../../runtime/index.js";
import { attach, type ProductAdapter } from "./attach.js";
import { attachmentGate } from "./deploy-gate.js";
import { attachmentDeps, runAttachmentDeployStep } from "./deploy-hook.js";
import { attachmentEnabled } from "./flag.js";
import { knownDomainsUnder } from "./known-domains.js";
import type { AttachmentRequest } from "./request-reader.js";
import { craneReleaseFileReader } from "./release-crane.js";
import { memoryStore, type RecordStore } from "./store.js";

vi.mock("./attach.js");
vi.mock("./deploy-hook.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./deploy-hook.js")>();
  return {
    ...actual,
    attachmentDeps: vi.fn(),
    runAttachmentDeployStep: vi.fn(actual.runAttachmentDeployStep),
  };
});
vi.mock("./flag.js");
vi.mock("./known-domains.js");
vi.mock("./release-crane.js");
vi.mock("./store.js");

const image: LockedImage = {
  reference: "registry.kore.local/orders:1.4.0",
  digest: "sha256:release",
  signer: "kore",
};

const environment = { name: "prod", features: {} };

const stop = {
  kind: "stop",
  reason: "The flag service has no caller row for orders.",
  nextStep: "Add the caller row, then deploy again.",
} as const;

function stubRunner(): Runner & { run: ReturnType<typeof vi.fn> } {
  return { run: vi.fn() } as unknown as Runner & {
    run: ReturnType<typeof vi.fn>;
  };
}

function productAdapter(): ProductAdapter {
  return { attach: vi.fn(), withdraw: vi.fn() };
}

function givenRequestsAndAdapter(
  requests: AttachmentRequest[],
  adapterFor: () => ProductAdapter,
): void {
  vi.mocked(attachmentDeps).mockImplementation((input) => ({
    reader: { read: vi.fn(async () => requests) },
    adapterFor,
    store: input.store,
    enabled: input.enabled,
    knownDomains: input.knownDomains,
  }));
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(attachmentEnabled).mockReturnValue(true);
  vi.mocked(knownDomainsUnder).mockResolvedValue(["identity", "kore-api"]);
  vi.mocked(runAttachmentDeployStep).mockResolvedValue({ kind: "proceed" });
});

test("reads nothing and runs no step when the attachment flag is off", async () => {
  vi.mocked(attachmentEnabled).mockReturnValue(false);
  const runner = stubRunner();

  await attachmentGate("/root", "orders", environment, runner, image);

  expect(runner.run).not.toHaveBeenCalled();
  expect(knownDomainsUnder).not.toHaveBeenCalled();
  expect(craneReleaseFileReader).not.toHaveBeenCalled();
  expect(attachmentDeps).not.toHaveBeenCalled();
  expect(runAttachmentDeployStep).not.toHaveBeenCalled();
});

test("stops the install with the reason and the next step when the step refuses", async () => {
  vi.mocked(runAttachmentDeployStep).mockResolvedValue(stop);

  const gate = attachmentGate(
    "/root",
    "orders",
    environment,
    stubRunner(),
    image,
  );

  await expect(gate).rejects.toThrow(stop.reason);
  await expect(gate).rejects.toThrow(stop.nextStep);
});

test("lets the install proceed when the step accepts", async () => {
  vi.mocked(runAttachmentDeployStep).mockResolvedValue({ kind: "proceed" });

  await expect(
    attachmentGate("/root", "orders", environment, stubRunner(), image),
  ).resolves.toBeUndefined();
});

test("runs the step for the named service and environment with the image digest and the known domains under the root", async () => {
  const store: RecordStore = {
    get: vi.fn(),
    put: vi.fn(),
    list: vi.fn(),
  };
  const reader = { read: vi.fn() };
  const deps = {
    reader,
    adapterFor: vi.fn(),
    store,
    enabled: true,
    knownDomains: ["identity", "kore-api"],
  };
  vi.mocked(memoryStore).mockReturnValue(store);
  vi.mocked(craneReleaseFileReader).mockReturnValue(reader);
  vi.mocked(attachmentDeps).mockReturnValue(deps);
  const runner = stubRunner();

  await attachmentGate("/root", "orders", environment, runner, image);

  expect(craneReleaseFileReader).toHaveBeenCalledWith(
    runner,
    "registry.kore.local/orders",
  );
  expect(knownDomainsUnder).toHaveBeenCalledWith("/root");
  expect(attachmentDeps).toHaveBeenCalledWith({
    root: "/root",
    enabled: true,
    store,
    releases: reader,
    digest: "sha256:release",
    knownDomains: ["identity", "kore-api"],
  });
  expect(runAttachmentDeployStep).toHaveBeenCalledWith("orders", "prod", deps);
});

test("keeps the registry port when it cuts the tag from the reference", async () => {
  const runner = stubRunner();

  await attachmentGate("/root", "orders", environment, runner, {
    ...image,
    reference: "registry.kore.local:5000/orders:1.4.0",
  });

  expect(craneReleaseFileReader).toHaveBeenCalledWith(
    runner,
    "registry.kore.local:5000/orders",
  );
});

test("stops the deploy before any product is asked when a request names a domain", async () => {
  const actual =
    await vi.importActual<typeof import("./deploy-hook.js")>(
      "./deploy-hook.js",
    );
  vi.mocked(runAttachmentDeployStep).mockImplementation(
    actual.runAttachmentDeployStep,
  );
  const adapter = productAdapter();
  const adapterFor = vi.fn(() => adapter);
  givenRequestsAndAdapter(
    [
      {
        member: "orders",
        memberKind: "service",
        environment: "prod",
        product: "flags",
        domain: "nonsuch",
      },
    ],
    adapterFor,
  );

  const gate = attachmentGate(
    "/root",
    "orders",
    environment,
    stubRunner(),
    image,
  );

  await expect(gate).rejects.toThrow(
    "Unknown domain nonsuch. The domains are: identity, kore-api.",
  );
  await expect(gate).rejects.toThrow("then deploy again");
  expect(adapterFor).not.toHaveBeenCalled();
  expect(attach).not.toHaveBeenCalled();
});

test("lets a request that names a known domain go on to its product", async () => {
  const actual =
    await vi.importActual<typeof import("./deploy-hook.js")>(
      "./deploy-hook.js",
    );
  vi.mocked(runAttachmentDeployStep).mockImplementation(
    actual.runAttachmentDeployStep,
  );
  const store: RecordStore = { get: vi.fn(), put: vi.fn(), list: vi.fn() };
  vi.mocked(memoryStore).mockReturnValue(store);
  const adapter = productAdapter();
  const request: AttachmentRequest = {
    member: "orders",
    memberKind: "service",
    environment: "prod",
    product: "flags",
    domain: "kore-api",
  };
  givenRequestsAndAdapter([request], () => adapter);
  vi.mocked(attach).mockResolvedValue({ kind: "accepted" });

  await expect(
    attachmentGate("/root", "orders", environment, stubRunner(), image),
  ).resolves.toBeUndefined();
  expect(attach).toHaveBeenCalledWith(request, adapter, store);
});
