import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  tenantSyncGate,
  tenantSyncGateFor,
  type TenantSyncRequest,
} from "./kore-api-database-restore-gate.js";

vi.mock("../config/index.js", () => ({ featureEnabled: vi.fn() }));

const request: TenantSyncRequest = { tenant: "orders" };
const environment = { name: "vps", features: {} };

beforeEach(() => {
  vi.resetAllMocks();
});

test.each(["not started", "running", "failed"] as const)(
  "refuses a tenant sync while the Kore API database restore is %s",
  (restore) => {
    const decision = tenantSyncGate(restore, request);

    expect(decision.started).toBe(false);
    expect(decision.message).toContain("Kore API database restore");
    expect(decision.message).toContain(
      `while the Kore API database restore is ${restore}`,
    );
  },
);

test("tells the operator to run the restore before the sync when it is not started", () => {
  const decision = tenantSyncGate("not started", request);

  expect(decision.message).toContain("Run the Kore API database restore");
});

test("tells the operator to run the restore again when it failed", () => {
  const decision = tenantSyncGate("failed", request);

  expect(decision.message).toContain(
    "run the Kore API database restore again to the end",
  );
});

test("starts a tenant sync once the Kore API database restore ended", () => {
  const decision = tenantSyncGate("ended", request);

  expect(decision.started).toBe(true);
  expect(decision.message).toBe("The tenant sync for orders starts.");
});

test("reads kore-api-restore-gate from the environment it is given", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);

  tenantSyncGateFor(environment);

  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    "kore-api-restore-gate",
  );
});

test("applies the restore order in an environment where kore-api-restore-gate is on", () => {
  vi.mocked(featureEnabled).mockReturnValue(true);
  const gate = tenantSyncGateFor(environment);

  expect(gate("running", request).started).toBe(false);
  expect(gate("ended", request).started).toBe(true);
});

test("refuses every tenant sync in an environment where kore-api-restore-gate is off, and names the flag", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const gate = tenantSyncGateFor(environment);

  const decision = gate("ended", request);

  expect(decision.started).toBe(false);
  expect(decision.message).toContain("kore-api-restore-gate is off in vps");
  expect(decision.message).toContain("Kore API database restore");
});
