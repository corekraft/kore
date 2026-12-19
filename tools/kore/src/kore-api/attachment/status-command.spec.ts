import { expect, test } from "vitest";
import type { AttachmentRecord } from "./record.js";
import { serviceStatusCommand } from "./status-command.js";

const base: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
  state: "pending",
  withdrawWanted: false,
};

const ordersRecords: AttachmentRecord[] = [
  { ...base, product: "flags", environment: "prod", state: "attached" },
  {
    ...base,
    product: "undercurrent",
    environment: "nonprod",
    state: "pending",
  },
  { ...base, product: "telemetry", environment: "prod", state: "failed" },
];

test("gives code 0 and the status rows of the named service as JSON", () => {
  const result = serviceStatusCommand("orders", ordersRecords);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.text)).toEqual([
    { product: "flags", environment: "prod", state: "attached" },
    { product: "undercurrent", environment: "nonprod", state: "pending" },
    { product: "telemetry", environment: "prod", state: "failed" },
  ]);
});

test("leaves out the records of other services", () => {
  const result = serviceStatusCommand("orders", [
    ...ordersRecords,
    { ...base, member: "billing", product: "undercurrent", state: "failed" },
  ]);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.text)).toHaveLength(3);
});

test("refuses an unknown service with a non-zero code and the fix", () => {
  const result = serviceStatusCommand("billing", ordersRecords);
  expect(result.code).not.toBe(0);
  expect(result.text).toContain("billing");
  expect(result.text).toContain("infra/services/billing.yaml");
});
