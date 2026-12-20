import { beforeEach, expect, test, vi } from "vitest";
import { attach, type Answer, type ProductAdapter } from "./attach.js";
import { deployDecision } from "./deploy-decision.js";
import { runAttachStep } from "./deploy-step.js";
import type { AttachmentRequest } from "./request-reader.js";
import { memoryStore } from "./store.js";

vi.mock("./attach.js");
vi.mock("./deploy-decision.js");

const knownDomains = ["factory", "kore-api", "undercurrent"];

const flagsRequest: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
};

const queueRequest: AttachmentRequest = {
  ...flagsRequest,
  product: "queue",
};

const accepted: Answer = { kind: "accepted" };

const refusal: Answer = {
  kind: "refused",
  reason: "The flag service has no caller row for orders.",
  nextStep: "Add the caller row, then deploy again.",
};

const unreachable: Answer = {
  kind: "unreachable",
  cause: "The flag service did not answer.",
  nextStep: "Deploy again when the flag service is up.",
};

const adapter: ProductAdapter = {
  attach: vi.fn(),
  withdraw: vi.fn(),
};

const store = memoryStore();

beforeEach(() => {
  vi.resetAllMocks();
});

test("calls no adapter and proceeds when the flag is off", async () => {
  const adapterFor = vi.fn(() => adapter);

  const decision = await runAttachStep(
    [flagsRequest, queueRequest],
    adapterFor,
    store,
    false,
    knownDomains,
  );

  expect(adapterFor).not.toHaveBeenCalled();
  expect(attach).not.toHaveBeenCalled();
  expect(decision).toEqual({ kind: "proceed" });
});

test("asks each request through its own product, in order, when the flag is on", async () => {
  const adapterFor = vi.fn(() => adapter);
  vi.mocked(attach).mockResolvedValue(accepted);
  vi.mocked(deployDecision).mockReturnValue({ kind: "proceed" });

  await runAttachStep(
    [flagsRequest, queueRequest],
    adapterFor,
    store,
    true,
    knownDomains,
  );

  expect(attach).toHaveBeenNthCalledWith(
    1,
    flagsRequest,
    adapter,
    expect.anything(),
  );
  expect(attach).toHaveBeenNthCalledWith(
    2,
    queueRequest,
    adapter,
    expect.anything(),
  );
  expect(adapterFor).toHaveBeenNthCalledWith(1, "flags");
  expect(adapterFor).toHaveBeenNthCalledWith(2, "queue");
});

test("hands each attach the store it was given, so every attach writes to the same store", async () => {
  const adapterFor = vi.fn(() => adapter);
  vi.mocked(attach).mockResolvedValue(accepted);
  vi.mocked(deployDecision).mockReturnValue({ kind: "proceed" });

  await runAttachStep([flagsRequest], adapterFor, store, true, knownDomains);

  expect(vi.mocked(attach).mock.calls[0]?.[2]).toBe(store);
});

test("decides the deploy from the answers of every request", async () => {
  const adapterFor = vi.fn(() => adapter);
  vi.mocked(attach)
    .mockResolvedValueOnce(accepted)
    .mockResolvedValueOnce(refusal);
  vi.mocked(deployDecision).mockReturnValue({ kind: "proceed" });

  await runAttachStep(
    [flagsRequest, queueRequest],
    adapterFor,
    store,
    true,
    knownDomains,
  );

  expect(deployDecision).toHaveBeenCalledWith([accepted, refusal]);
});

test("stops with the reason and next step when a product refuses", async () => {
  const adapterFor = vi.fn(() => adapter);
  vi.mocked(attach).mockResolvedValue(refusal);
  vi.mocked(deployDecision).mockReturnValue({
    kind: "stop",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  });

  const decision = await runAttachStep(
    [flagsRequest],
    adapterFor,
    store,
    true,
    knownDomains,
  );

  expect(decision).toEqual({
    kind: "stop",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  });
});

test("proceeds when a product is down, because the attach keeps its record pending", async () => {
  const adapterFor = vi.fn(() => adapter);
  vi.mocked(attach).mockResolvedValue(unreachable);
  vi.mocked(deployDecision).mockReturnValue({ kind: "proceed" });

  const decision = await runAttachStep(
    [flagsRequest],
    adapterFor,
    store,
    true,
    knownDomains,
  );

  expect(deployDecision).toHaveBeenCalledWith([unreachable]);
  expect(decision).toEqual({ kind: "proceed" });
});
