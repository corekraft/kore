import { expect, test, vi } from "vitest";
import {
  AdapterUnreachable,
  type Answer,
  type ProductAdapter,
} from "./attach.js";
import { runAttachmentDeployStep, unwiredAdapter } from "./deploy-hook.js";
import type { AttachmentRequest, RequestReader } from "./request-reader.js";
import { memoryStore } from "./store.js";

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

const refusal: Answer = {
  kind: "refused",
  reason: "The flag service has no caller row for orders.",
  nextStep: "Add the caller row, then deploy again.",
};

function stubReader(requests: AttachmentRequest[]): RequestReader {
  return { read: vi.fn(async () => requests) };
}

function stubAdapter(answer: Answer): ProductAdapter {
  return {
    attach: vi.fn(async () => answer),
    withdraw: vi.fn(async () => {}),
  };
}

test("stops with the reason and next step when a product refuses the attach", async () => {
  const decision = await runAttachmentDeployStep("orders", "prod", {
    reader: stubReader([prodFlags]),
    adapterFor: () => stubAdapter(refusal),
    store: memoryStore(),
    enabled: true,
  });

  expect(decision).toEqual({
    kind: "stop",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  });
});

test("reads nothing and proceeds when the attachment flag is off", async () => {
  const read = vi.fn(async () => [prodFlags]);
  const adapterFor = vi.fn(() => stubAdapter(refusal));

  const decision = await runAttachmentDeployStep("orders", "prod", {
    reader: { read },
    adapterFor,
    store: memoryStore(),
    enabled: false,
  });

  expect(read).not.toHaveBeenCalled();
  expect(adapterFor).not.toHaveBeenCalled();
  expect(decision).toEqual({ kind: "proceed" });
});

test("asks only the requests of the named environment", async () => {
  const attach = vi.fn(async () => ({ kind: "accepted" }) as const);

  await runAttachmentDeployStep("orders", "prod", {
    reader: stubReader([prodFlags, stagingFlags]),
    adapterFor: () => ({ attach, withdraw: vi.fn(async () => {}) }),
    store: memoryStore(),
    enabled: true,
  });

  expect(attach).toHaveBeenCalledTimes(1);
  expect(attach).toHaveBeenCalledWith(prodFlags);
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
