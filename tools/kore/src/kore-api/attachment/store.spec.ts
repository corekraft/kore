import { expect, test } from "vitest";
import { attachmentKey, type AttachmentRecord } from "./record.js";
import { asyncOf, memoryAsyncStore, memoryStore } from "./store.js";

const orders: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
  state: "pending",
  withdrawWanted: false,
};
const billing: AttachmentRecord = { ...orders, member: "billing" };

test("gets a record back by the key of its member, environment and product", () => {
  const store = memoryStore();
  store.put(orders);
  store.put(billing);
  expect(store.get(attachmentKey(orders))).toEqual(orders);
});

test("lists both records after two puts", () => {
  const store = memoryStore();
  store.put(orders);
  store.put(billing);
  expect(store.list()).toHaveLength(2);
  expect(store.list()).toEqual(expect.arrayContaining([orders, billing]));
});

test("a put with the same key replaces the record before it", () => {
  const store = memoryStore();
  store.put(orders);
  const attached: AttachmentRecord = { ...orders, state: "attached" };
  store.put(attached);
  expect(store.list()).toEqual([attached]);
  expect(store.get(attachmentKey(orders))).toEqual(attached);
});

test("put then get of the async store returns the record", async () => {
  const store = memoryAsyncStore();
  await store.put(orders);
  expect(await store.get(attachmentKey(orders))).toEqual(orders);
});

test("lists each record of the async store after two puts", async () => {
  const store = memoryAsyncStore();
  await store.put(orders);
  await store.put(billing);
  expect(await store.list()).toEqual(expect.arrayContaining([orders, billing]));
  expect(await store.list()).toHaveLength(2);
});

test("the async store of a memory store shows the records the sync store holds", async () => {
  const sync = memoryStore();
  sync.put(orders);
  sync.put(billing);
  const store = asyncOf(sync);
  expect(await store.get(attachmentKey(orders))).toEqual(orders);
  expect(await store.list()).toEqual(expect.arrayContaining([orders, billing]));
});

test("a put through the async store lands in the sync store it wraps", async () => {
  const sync = memoryStore();
  await asyncOf(sync).put(orders);
  expect(sync.get(attachmentKey(orders))).toEqual(orders);
});
