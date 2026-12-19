import { expect, test } from "vitest";
import { AdapterUnreachable, attach, type ProductAdapter } from "./attach.js";
import type { AttachmentRecord } from "./record.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { RecordStore } from "./store.js";

const request: AttachmentRequest = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
};

function recordingStore(seed?: AttachmentRecord): {
  store: RecordStore;
  saved: AttachmentRecord[];
} {
  const saved: AttachmentRecord[] = [];
  return {
    saved,
    store: {
      get: () => seed,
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
  attach: async () => ({
    kind: "unreachable",
    cause: "The flag service did not answer.",
    nextStep: "Deploy again when the flag service is up.",
  }),
  withdraw: async () => {},
};

const throwingUnreachable: ProductAdapter = {
  attach: async () => {
    throw new AdapterUnreachable(
      "connect ECONNREFUSED 10.0.0.7:443",
      "Start the flag service, then deploy again.",
    );
  },
  withdraw: async () => {},
};

const throwingBug: ProductAdapter = {
  attach: async () => {
    throw new Error("The flag adapter has no URL configured.");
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

test("saves the record as pending and returns the cause when the product answers unreachable", async () => {
  const { store, saved } = recordingStore();
  const answer = await attach(request, unreachable, store);
  expect(saved).toEqual([
    { ...request, state: "pending", withdrawWanted: false },
  ]);
  expect(answer).toEqual({
    kind: "unreachable",
    cause: "The flag service did not answer.",
    nextStep: "Deploy again when the flag service is up.",
  });
});

test("an AdapterUnreachable thrown by the adapter saves the record as pending and returns its cause", async () => {
  const { store, saved } = recordingStore();
  const answer = await attach(request, throwingUnreachable, store);
  expect(saved).toEqual([
    { ...request, state: "pending", withdrawWanted: false },
  ]);
  expect(answer).toEqual({
    kind: "unreachable",
    cause: "connect ECONNREFUSED 10.0.0.7:443",
    nextStep: "Start the flag service, then deploy again.",
  });
});

test("an error thrown by the adapter that is not AdapterUnreachable makes attach throw and saves nothing", async () => {
  const { store, saved } = recordingStore();
  await expect(attach(request, throwingBug, store)).rejects.toThrow(
    "The flag adapter has no URL configured.",
  );
  expect(saved).toEqual([]);
});

test("an unreachable answer keeps an attached record attached and keeps its withdrawWanted", async () => {
  const stored: AttachmentRecord = {
    ...request,
    state: "attached",
    withdrawWanted: true,
  };
  const { store, saved } = recordingStore(stored);
  await attach(request, unreachable, store);
  expect(saved).toEqual([
    { ...request, state: "attached", withdrawWanted: true },
  ]);
});

test("a refusal for an attached record returns the refusal and keeps the record attached", async () => {
  const stored: AttachmentRecord = {
    ...request,
    state: "attached",
    withdrawWanted: false,
  };
  const { store, saved } = recordingStore(stored);
  const answer = await attach(request, refusing, store);
  expect(answer).toEqual({
    kind: "refused",
    reason: "The flag service has no caller row for orders.",
    nextStep: "Add the caller row, then deploy again.",
  });
  expect(saved).toEqual([
    { ...request, state: "attached", withdrawWanted: false },
  ]);
});

test("an accepted answer for a withdrawn record saves it attached", async () => {
  const stored: AttachmentRecord = {
    ...request,
    state: "withdrawn",
    withdrawWanted: false,
  };
  const { store, saved } = recordingStore(stored);
  await attach(request, accepting, store);
  expect(saved).toEqual([
    { ...request, state: "attached", withdrawWanted: false },
  ]);
});
