import { expect, test } from "vitest";
import { attachmentKey, type AttachmentRecord } from "./record.js";
import { memoryStore } from "./store.js";

const orders: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
  state: "pending",
  withdrawWanted: false,
};
const billing: AttachmentRecord = { ...orders, member: "billing" };

test("answers each call with a promise, as a sql store does", async () => {
  const store = memoryStore();
  expect(store.put(orders)).toBeInstanceOf(Promise);
  expect(store.get(attachmentKey(orders))).toBeInstanceOf(Promise);
  expect(store.list()).toBeInstanceOf(Promise);
});

test("put then get returns the record", async () => {
  const store = memoryStore();
  await store.put(orders);
  expect(await store.get(attachmentKey(orders))).toEqual(orders);
});

test("gets a record back by the key of its member, environment and product", async () => {
  const store = memoryStore();
  await store.put(orders);
  await store.put(billing);
  expect(await store.get(attachmentKey(orders))).toEqual(orders);
});

test("lists each record after two puts", async () => {
  const store = memoryStore();
  await store.put(orders);
  await store.put(billing);
  expect(await store.list()).toHaveLength(2);
  expect(await store.list()).toEqual(expect.arrayContaining([orders, billing]));
});

test("a put with the same key replaces the record before it", async () => {
  const store = memoryStore();
  await store.put(orders);
  const attached: AttachmentRecord = { ...orders, state: "attached" };
  await store.put(attached);
  expect(await store.list()).toEqual([attached]);
  expect(await store.get(attachmentKey(orders))).toEqual(attached);
});
