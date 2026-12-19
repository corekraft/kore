import { expect, test } from "vitest";
import type { AttachmentRecord } from "./record.js";
import { statusRows } from "./status.js";

const base: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
  state: "pending",
  withdrawWanted: false,
};

test("gives one row for each record, with its product, environment and state", () => {
  const rows = statusRows([
    { ...base, product: "flags", environment: "prod", state: "attached" },
    {
      ...base,
      product: "undercurrent",
      environment: "nonprod",
      state: "pending",
    },
    { ...base, product: "telemetry", environment: "prod", state: "failed" },
  ]);
  expect(rows).toEqual([
    { product: "flags", environment: "prod", state: "attached" },
    { product: "undercurrent", environment: "nonprod", state: "pending" },
    { product: "telemetry", environment: "prod", state: "failed" },
  ]);
});

test("gives an empty list when there are no records", () => {
  expect(statusRows([])).toEqual([]);
});
