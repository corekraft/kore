import { expect, test, vi } from "vitest";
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

const stubRows = [
  {
    product: "flags",
    environment: "prod",
    state: "attached" as const,
    domain: null,
  },
];

test("prints the status row of the service with its domain, as JSON text", () => {
  const result = serviceStatusCommand("undercurrent", [
    {
      ...base,
      member: "undercurrent",
      product: "undercurrent",
      environment: "nonprod",
      state: "attached",
      domain: "undercurrent",
    },
  ]);
  expect(result.text).toBe(
    [
      "[",
      "  {",
      '    "product": "undercurrent",',
      '    "environment": "nonprod",',
      '    "state": "attached",',
      '    "domain": "undercurrent"',
      "  }",
      "]",
      "",
    ].join("\n"),
  );
});

test("prints the domain as null in the JSON for a record with no domain", () => {
  const result = serviceStatusCommand("orders", [
    { ...base, product: "flags", environment: "prod", state: "attached" },
  ]);
  expect(result.text).toContain('"domain": null');
});

test("gives code 0 and the rows from the row reader as JSON", () => {
  const readRows = vi.fn(() => stubRows);
  const result = serviceStatusCommand("orders", ordersRecords, readRows);
  expect(result.code).toBe(0);
  expect(JSON.parse(result.text)).toEqual(stubRows);
});

test("passes only the records of the named service to the row reader", () => {
  const readRows = vi.fn(() => stubRows);
  serviceStatusCommand(
    "orders",
    [
      ...ordersRecords,
      { ...base, member: "billing", product: "undercurrent", state: "failed" },
    ],
    readRows,
  );
  expect(readRows).toHaveBeenCalledWith(ordersRecords);
});

test("refuses an unknown service with a non-zero code and the fix, without reading rows", () => {
  const readRows = vi.fn(() => stubRows);
  const result = serviceStatusCommand("billing", ordersRecords, readRows);
  expect(result.code).not.toBe(0);
  expect(result.text).toContain("billing");
  expect(result.text).toContain("infra/services/billing.yaml");
  expect(readRows).not.toHaveBeenCalled();
});
