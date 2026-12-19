import { beforeEach, expect, test, vi } from "vitest";
import type { LockedImage } from "../../images/index.js";
import type { Runner } from "../../runtime/index.js";
import { attachmentGate } from "./deploy-gate.js";
import { attachmentDeps, runAttachmentDeployStep } from "./deploy-hook.js";
import { attachmentEnabled } from "./flag.js";
import { craneReleaseFileReader } from "./release-crane.js";
import { memoryAsyncStore, type AsyncRecordStore } from "./store.js";

vi.mock("./deploy-hook.js");
vi.mock("./flag.js");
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

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(attachmentEnabled).mockReturnValue(true);
  vi.mocked(runAttachmentDeployStep).mockResolvedValue({ kind: "proceed" });
});

test("reads nothing and runs no step when the attachment flag is off", async () => {
  vi.mocked(attachmentEnabled).mockReturnValue(false);
  const runner = stubRunner();

  await attachmentGate("/root", "orders", environment, runner, image);

  expect(runner.run).not.toHaveBeenCalled();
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

test("runs the step for the named service and environment with the image digest", async () => {
  const store: AsyncRecordStore = {
    get: vi.fn(),
    put: vi.fn(),
    list: vi.fn(),
  };
  const reader = { read: vi.fn() };
  const deps = { reader, adapterFor: vi.fn(), store, enabled: true };
  vi.mocked(memoryAsyncStore).mockReturnValue(store);
  vi.mocked(craneReleaseFileReader).mockReturnValue(reader);
  vi.mocked(attachmentDeps).mockReturnValue(deps);
  const runner = stubRunner();

  await attachmentGate("/root", "orders", environment, runner, image);

  expect(craneReleaseFileReader).toHaveBeenCalledWith(
    runner,
    "registry.kore.local/orders",
  );
  expect(attachmentDeps).toHaveBeenCalledWith(
    "/root",
    true,
    store,
    reader,
    "sha256:release",
  );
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
