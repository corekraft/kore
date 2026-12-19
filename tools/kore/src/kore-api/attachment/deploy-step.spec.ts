import { expect, test } from "vitest";
import {
  AdapterUnreachable,
  type Answer,
  type ProductAdapter,
} from "./attach.js";
import { runAttachStep } from "./deploy-step.js";
import type { AttachmentRequest } from "./request-reader.js";
import { memoryStore } from "./store.js";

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

const refusal: Answer = {
  kind: "refused",
  reason: "The flag service has no caller row for orders.",
  nextStep: "Add the caller row, then deploy again.",
};

function stubProducts(answer: () => Promise<Answer>): {
  adapterFor: (product: string) => ProductAdapter;
  asked: string[];
} {
  const asked: string[] = [];
  const adapterFor = (): ProductAdapter => ({
    attach: async (request) => {
      asked.push(request.product);
      return answer();
    },
    withdraw: async () => {},
  });
  return { adapterFor, asked };
}

test("calls no adapter and proceeds when the flag is off", async () => {
  const { adapterFor, asked } = stubProducts(async () => refusal);

  const decision = await runAttachStep(
    [flagsRequest, queueRequest],
    adapterFor,
    memoryStore(),
    false,
  );

  expect(asked).toEqual([]);
  expect(decision).toEqual({ kind: "proceed" });
});

test("asks each request once, in order, when the flag is on", async () => {
  const { adapterFor, asked } = stubProducts(async () => ({
    kind: "accepted",
  }));

  const decision = await runAttachStep(
    [flagsRequest, queueRequest],
    adapterFor,
    memoryStore(),
    true,
  );

  expect(asked).toEqual(["flags", "queue"]);
  expect(decision).toEqual({ kind: "proceed" });
});

test("stops with the reason and next step when a product refuses", async () => {
  const { adapterFor } = stubProducts(async () => refusal);

  const decision = await runAttachStep(
    [flagsRequest],
    adapterFor,
    memoryStore(),
    true,
  );

  expect(decision).toEqual({
    kind: "stop",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  });
});

test("proceeds and keeps a pending record when a product is down", async () => {
  const { adapterFor } = stubProducts(async () => {
    throw new AdapterUnreachable(
      "connect ECONNREFUSED 10.0.0.7:443",
      "Start the flag service, then deploy again.",
    );
  });
  const store = memoryStore();

  const decision = await runAttachStep([flagsRequest], adapterFor, store, true);

  expect(decision).toEqual({ kind: "proceed" });
  expect(store.list().map((record) => record.state)).toEqual(["pending"]);
});
