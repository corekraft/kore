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
    { product: "flags", environment: "prod", state: "attached", domain: null },
    {
      product: "undercurrent",
      environment: "nonprod",
      state: "pending",
      domain: null,
    },
    {
      product: "telemetry",
      environment: "prod",
      state: "failed",
      domain: null,
    },
  ]);
});

test("gives the domain of each record, and null for a record with no domain", () => {
  const rows = statusRows([
    {
      ...base,
      product: "undercurrent",
      environment: "nonprod",
      state: "attached",
      domain: "undercurrent",
    },
    base,
  ]);
  expect(rows).toEqual([
    {
      product: "undercurrent",
      environment: "nonprod",
      state: "attached",
      domain: "undercurrent",
    },
    { product: "flags", environment: "prod", state: "pending", domain: null },
  ]);
});

test("gives an empty list when there are no records", () => {
  expect(statusRows([])).toEqual([]);
});
