import { beforeEach, expect, test, vi } from "vitest";
import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import {
  attachmentDeps,
  runAttachmentDeployStep,
  unwiredAdapter,
} from "./deploy-hook.js";
import { runAttachStep } from "./deploy-step.js";
import { attachmentKey, type AttachmentRecord } from "./record.js";
import type { ReleaseFileReader } from "./release-file.js";
import type { AttachmentRequest, RequestReader } from "./request-reader.js";
import { fileServiceFiles } from "./service-files.js";
import type { RecordStore } from "./store.js";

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

function inMemoryStore(): RecordStore {
  const records = new Map<string, AttachmentRecord>();
  return {
    get: (key) => records.get(key),
    put: (record) => {
      records.set(attachmentKey(record), record);
    },
    list: () => [...records.values()],
  };
}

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
    store: inMemoryStore(),
    enabled: true,
  });

  expect(decision).toEqual(stop);
});

test("reads nothing and proceeds when the attachment flag is off", async () => {
  const read = vi.fn(async () => [prodFlags]);

  const decision = await runAttachmentDeployStep("orders", "prod", {
    reader: { read },
    adapterFor: () => stubAdapter(),
    store: inMemoryStore(),
    enabled: false,
  });

  expect(read).not.toHaveBeenCalled();
  expect(runAttachStep).not.toHaveBeenCalled();
  expect(decision).toEqual({ kind: "proceed" });
});

test("asks the attach step only the requests of the named environment", async () => {
  const adapterFor = () => stubAdapter();
  const store = inMemoryStore();
  vi.mocked(runAttachStep).mockResolvedValue({ kind: "proceed" });

  await runAttachmentDeployStep("orders", "prod", {
    reader: stubReader([prodFlags, stagingFlags]),
    adapterFor,
    store,
    enabled: true,
  });

  expect(runAttachStep).toHaveBeenCalledTimes(1);
  expect(runAttachStep).toHaveBeenCalledWith(
    [prodFlags],
    adapterFor,
    store,
    true,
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

  attachmentDeps("/repo", true, inMemoryStore(), releases, RELEASE_DIGEST);

  expect(fileServiceFiles).toHaveBeenCalledWith(
    "/repo",
    releases,
    RELEASE_DIGEST,
  );
});

test("the deps carry the store they are given, with no store of their own", () => {
  const store = inMemoryStore();

  const deps = attachmentDeps(
    "/repo",
    true,
    store,
    releaseReader(),
    RELEASE_DIGEST,
  );

  expect(deps.store).toBe(store);
  expect(deps.enabled).toBe(true);
});
