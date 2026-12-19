import type { Dirent } from "node:fs";
import { access, readdir } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import type { LockedImage } from "../../images/index.js";
import type { Runner } from "../../runtime/index.js";
import { attach, type ProductAdapter } from "./attach.js";
import { attachmentGate } from "./deploy-gate.js";
import { attachmentDeps, runAttachmentDeployStep } from "./deploy-hook.js";
import { attachmentEnabled } from "./flag.js";
import type { AttachmentRequest } from "./request-reader.js";
import { craneReleaseFileReader } from "./release-crane.js";
import { memoryStore, type RecordStore } from "./store.js";

vi.mock("node:fs/promises", () => ({ readdir: vi.fn(), access: vi.fn() }));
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

const domains = ["factory", "kore-api", "undercurrent"];

const domainsFolder = join("/root", "docs", "domains");

function stubRunner(): Runner & { run: ReturnType<typeof vi.fn> } {
  return { run: vi.fn() } as unknown as Runner & {
    run: ReturnType<typeof vi.fn>;
  };
}

function flagsRequest(domain: string): AttachmentRequest {
  return {
    member: "orders",
    memberKind: "service",
    environment: "prod",
    product: "flags",
    domain,
  };
}

function productAdapter(): ProductAdapter {
  return { attach: vi.fn(), withdraw: vi.fn() };
}

function givenDomainFolders(names: readonly string[]): void {
  const entries = names.map(
    (name) => ({ name, isDirectory: () => true }) as unknown as Dirent,
  );
  vi.mocked(readdir).mockResolvedValue(entries as never);
  vi.mocked(access).mockImplementation(async (path) => {
    const charters = names.map((name) =>
      join(domainsFolder, name, "CHARTER.md"),
    );
    if (charters.includes(String(path))) {
      return;
    }
    throw new Error(`ENOENT: no such file, access '${String(path)}'`);
  });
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
  vi.mocked(runAttachmentDeployStep).mockResolvedValue({ kind: "proceed" });
  givenDomainFolders(domains);
});

test("reads nothing and runs no step when the attachment flag is off", async () => {
  vi.mocked(attachmentEnabled).mockReturnValue(false);
  const runner = stubRunner();

  await attachmentGate("/root", "orders", environment, runner, image);

  expect(runner.run).not.toHaveBeenCalled();
  expect(readdir).not.toHaveBeenCalled();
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

test("runs the step for the named service and environment with the image digest and the known domains", async () => {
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
    knownDomains: domains,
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
  expect(attachmentDeps).toHaveBeenCalledWith({
    root: "/root",
    enabled: true,
    store,
    releases: reader,
    digest: "sha256:release",
    knownDomains: domains,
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

test("gives the attach step only the domain folders that have a CHARTER.md", async () => {
  givenDomainFolders(["factory"]);
  vi.mocked(readdir).mockResolvedValue([
    { name: "factory", isDirectory: () => true },
    { name: "scratch", isDirectory: () => true },
    { name: "README.md", isDirectory: () => false },
  ] as never);

  await attachmentGate("/root", "orders", environment, stubRunner(), image);

  expect(readdir).toHaveBeenCalledWith(domainsFolder, { withFileTypes: true });
  expect(attachmentDeps).toHaveBeenCalledWith(
    expect.objectContaining({ knownDomains: ["factory"] }),
  );
});

test("stops the install and names the domains folder when it cannot be read", async () => {
  vi.mocked(readdir).mockRejectedValue(new Error("ENOENT"));

  const gate = attachmentGate(
    "/root",
    "orders",
    environment,
    stubRunner(),
    image,
  );

  await expect(gate).rejects.toThrow(domainsFolder);
  expect(runAttachmentDeployStep).not.toHaveBeenCalled();
});

test("stops the deploy before any product is asked when a request names an unknown domain", async () => {
  const actual =
    await vi.importActual<typeof import("./deploy-hook.js")>(
      "./deploy-hook.js",
    );
  vi.mocked(runAttachmentDeployStep).mockImplementation(
    actual.runAttachmentDeployStep,
  );
  const adapter = productAdapter();
  const adapterFor = vi.fn(() => adapter);
  givenRequestsAndAdapter([flagsRequest("nonsuch")], adapterFor);

  await expect(
    attachmentGate("/root", "orders", environment, stubRunner(), image),
  ).rejects.toThrow("Unknown domain nonsuch.");
  expect(adapterFor).not.toHaveBeenCalled();
  expect(attach).not.toHaveBeenCalled();
});

test("goes on to ask the product when a request names a known domain", async () => {
  const actual =
    await vi.importActual<typeof import("./deploy-hook.js")>(
      "./deploy-hook.js",
    );
  vi.mocked(runAttachmentDeployStep).mockImplementation(
    actual.runAttachmentDeployStep,
  );
  vi.mocked(attach).mockResolvedValue({ kind: "accepted" });
  const adapter = productAdapter();
  const adapterFor = vi.fn(() => adapter);
  givenRequestsAndAdapter([flagsRequest("undercurrent")], adapterFor);

  await expect(
    attachmentGate("/root", "orders", environment, stubRunner(), image),
  ).resolves.toBeUndefined();
  expect(adapterFor).toHaveBeenCalledWith("flags");
  expect(attach).toHaveBeenCalledTimes(1);
});
