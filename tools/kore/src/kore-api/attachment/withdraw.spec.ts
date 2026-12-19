import { expect, test } from "vitest";
import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import type { AttachmentRecord } from "./record.js";
import type { AttachmentRequest } from "./request-reader.js";
import type { RecordStore } from "./store.js";
import { withdrawMember } from "./withdraw.js";

const agentInProd: AttachmentRecord = {
  member: "agent-7",
  memberKind: "agent",
  environment: "prod",
  product: "flags",
  state: "attached",
  withdrawWanted: false,
};
const agentInNonprod: AttachmentRecord = {
  ...agentInProd,
  environment: "nonprod",
};

const keyOf = (record: AttachmentRecord): string =>
  [record.member, record.environment, record.product].join("/");

function fakeStore(seed: AttachmentRecord[]): RecordStore {
  const records = [...seed];
  const indexOf = (record: AttachmentRecord): number =>
    records.findIndex((held) => keyOf(held) === keyOf(record));
  return {
    get: (key) => records.find((held) => keyOf(held) === key),
    put: (record) => {
      const index = indexOf(record);
      if (index === -1) {
        records.push(record);
      } else {
        records[index] = record;
      }
    },
    list: () => [...records],
  };
}

function withdrawingAdapter(calls: AttachmentRequest[]): ProductAdapter {
  return {
    attach: async () => ({ kind: "accepted" }),
    withdraw: async (request) => {
      calls.push(request);
    },
  };
}

const unreachableAdapter: ProductAdapter = {
  attach: async () => ({ kind: "accepted" }),
  withdraw: async () => {
    throw new AdapterUnreachable(
      "The flag service did not answer.",
      "Deploy again when the flag service is up.",
    );
  },
};

test("withdraws each attached record of one agent and lists both as withdrawn", async () => {
  const calls: AttachmentRequest[] = [];
  const store = fakeStore([agentInProd, agentInNonprod]);
  await withdrawMember("agent-7", store, () => withdrawingAdapter(calls));
  expect(calls.map((call) => call.environment)).toEqual(["prod", "nonprod"]);
  expect(store.list()).toEqual([
    { ...agentInProd, state: "withdrawn", withdrawWanted: false },
    { ...agentInNonprod, state: "withdrawn", withdrawWanted: false },
  ]);
});

test("withdraws a pending record and leaves a failed record of the same agent as it is", async () => {
  const pending: AttachmentRecord = { ...agentInProd, state: "pending" };
  const failed: AttachmentRecord = { ...agentInNonprod, state: "failed" };
  const store = fakeStore([pending, failed]);
  await withdrawMember("agent-7", store, () => withdrawingAdapter([]));
  expect(store.list()).toEqual([
    { ...pending, state: "withdrawn", withdrawWanted: false },
    failed,
  ]);
});

test("a repeat call changes nothing once every record is withdrawn", async () => {
  const calls: AttachmentRequest[] = [];
  const store = fakeStore([agentInProd, agentInNonprod]);
  await withdrawMember("agent-7", store, () => withdrawingAdapter(calls));
  const afterFirstCall = store.list();
  await withdrawMember("agent-7", store, () => withdrawingAdapter(calls));
  expect(store.list()).toEqual(afterFirstCall);
  expect(calls).toHaveLength(2);
});

test("an unreachable product sets withdrawWanted and keeps the record attached", async () => {
  const store = fakeStore([agentInProd]);
  await withdrawMember("agent-7", store, () => unreachableAdapter);
  expect(store.list()).toEqual([
    { ...agentInProd, state: "attached", withdrawWanted: true },
  ]);
});

test("a withdrawal that succeeds clears withdrawWanted left by an earlier unreachable product", async () => {
  const wanted: AttachmentRecord = { ...agentInProd, withdrawWanted: true };
  const store = fakeStore([wanted]);
  await withdrawMember("agent-7", store, () => withdrawingAdapter([]));
  expect(store.list()).toEqual([
    { ...wanted, state: "withdrawn", withdrawWanted: false },
  ]);
});

test("leaves the records of other members as they are", async () => {
  const otherAgent: AttachmentRecord = { ...agentInProd, member: "agent-8" };
  const store = fakeStore([agentInProd, otherAgent]);
  await withdrawMember("agent-7", store, () => withdrawingAdapter([]));
  expect(store.list()).toEqual([
    { ...agentInProd, state: "withdrawn", withdrawWanted: false },
    otherAgent,
  ]);
});

test("an error that is not AdapterUnreachable makes withdrawMember throw and changes no record", async () => {
  const brokenAdapter: ProductAdapter = {
    attach: async () => ({ kind: "accepted" }),
    withdraw: async () => {
      throw new Error("The flag adapter has no URL configured.");
    },
  };
  const store = fakeStore([agentInProd]);
  await expect(
    withdrawMember("agent-7", store, () => brokenAdapter),
  ).rejects.toThrow("The flag adapter has no URL configured.");
  expect(store.list()).toEqual([agentInProd]);
});
