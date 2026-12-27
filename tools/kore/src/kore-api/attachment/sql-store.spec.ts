import { expect, test } from "vitest";
import { attachmentKey, type AttachmentRecord } from "./record.js";
import {
  attachmentSchemaSql,
  sqlRecordStore,
  type SqlClient,
} from "./sql-store.js";

const orders: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
  state: "pending",
  withdrawWanted: false,
};
const billing: AttachmentRecord = { ...orders, member: "billing" };

function fakeSqlClient() {
  const rows = new Map<string, string>();
  const statements: string[] = [];
  const client: SqlClient = {
    async query(text, params) {
      statements.push(text);
      if (text.startsWith("INSERT")) {
        const [key, , , , , record] = params as [
          string,
          string,
          string,
          string,
          string,
          string,
        ];
        if (rows.has(key) && !text.includes("ON CONFLICT")) {
          throw new Error(`duplicate key value for ${key}`);
        }
        rows.set(key, record);
        return [];
      }
      if (text.includes("WHERE key")) {
        const [key] = params as [string];
        const record = rows.get(key);
        return record === undefined ? [] : [{ record }];
      }
      return [...rows.values()].map((record) => ({ record }));
    },
  };
  return { client, rows, statements };
}

test("put then get returns the record the store was given", async () => {
  const { client } = fakeSqlClient();
  const store = sqlRecordStore(client);
  await store.put(orders);
  expect(await store.get(attachmentKey(orders))).toEqual(orders);
});

test("a second put of the same key upserts one row instead of adding one", async () => {
  const { client, rows, statements } = fakeSqlClient();
  const store = sqlRecordStore(client);
  await store.put(orders);
  const attached: AttachmentRecord = { ...orders, state: "attached" };
  await store.put(attached);
  expect(rows.size).toBe(1);
  expect(statements[1]).toContain("ON CONFLICT");
  expect(await store.get(attachmentKey(orders))).toEqual(attached);
});

test("get of an unknown key returns nothing", async () => {
  const { client } = fakeSqlClient();
  const store = sqlRecordStore(client);
  await store.put(billing);
  expect(await store.get(attachmentKey(orders))).toBeUndefined();
});

test("list returns every record put", async () => {
  const { client } = fakeSqlClient();
  const store = sqlRecordStore(client);
  await store.put(orders);
  await store.put(billing);
  expect(await store.list()).toEqual(expect.arrayContaining([orders, billing]));
  expect(await store.list()).toHaveLength(2);
});

test("the schema is one CREATE TABLE IF NOT EXISTS for attachment_records", () => {
  expect(attachmentSchemaSql).toMatch(
    /^CREATE TABLE IF NOT EXISTS attachment_records \(/,
  );
  expect(attachmentSchemaSql).toContain("key text PRIMARY KEY");
  expect(attachmentSchemaSql.match(/;/g) ?? []).toHaveLength(0);
});
