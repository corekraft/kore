import { expect, test } from "vitest";
import { attach, type ProductAdapter } from "./attach.js";
import type { AttachmentRecord } from "./record.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { RecordStore } from "./store.js";

const request: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
};

function recordingStore(): { store: RecordStore; saved: AttachmentRecord[] } {
  const saved: AttachmentRecord[] = [];
  return {
    saved,
    store: {
      get: () => undefined,
      put: (record) => {
        saved.push(record);
      },
      list: () => saved,
    },
  };
}

const accepting: ProductAdapter = {
  attach: async () => ({ kind: "accepted" }),
  withdraw: async () => {},
};

const refusing: ProductAdapter = {
  attach: async () => ({
    kind: "refused",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  }),
  withdraw: async () => {},
};

const unreachable: ProductAdapter = {
  attach: async () => ({ kind: "unreachable" }),
  withdraw: async () => {},
};

const throwing: ProductAdapter = {
  attach: async () => {
    throw new Error("connect ECONNREFUSED");
  },
  withdraw: async () => {},
};

test("saves the record as attached and returns accepted when the product accepts", async () => {
  const { store, saved } = recordingStore();
  const answer = await attach(request, accepting, store);
  expect(saved).toEqual([
    { ...request, state: "attached", withdrawWanted: false },
  ]);
  expect(answer).toEqual({ kind: "accepted" });
});

test("saves the record as failed and returns the refusal when the product refuses", async () => {
  const { store, saved } = recordingStore();
  const answer = await attach(request, refusing, store);
  expect(saved).toEqual([
    { ...request, state: "failed", withdrawWanted: false },
  ]);
  expect(answer).toEqual({
    kind: "refused",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  });
});

test("saves the record as pending and returns unreachable when the product cannot be reached", async () => {
  const { store, saved } = recordingStore();
  const answer = await attach(request, unreachable, store);
  expect(saved).toEqual([
    { ...request, state: "pending", withdrawWanted: false },
  ]);
  expect(answer).toEqual({ kind: "unreachable" });
});

test("a fault thrown by the adapter saves the record as pending and returns unreachable", async () => {
  const { store, saved } = recordingStore();
  const answer = await attach(request, throwing, store);
  expect(saved).toEqual([
    { ...request, state: "pending", withdrawWanted: false },
  ]);
  expect(answer).toEqual({ kind: "unreachable" });
});
