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
