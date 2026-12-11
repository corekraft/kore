import { expect, test, vi } from "vitest";
import * as ops from "./index.js";
import { OPS_ACTIONS, opsReport } from "./report.js";
import { checkRecovery, loadRecovery } from "./recovery.js";

vi.mock("./report.js");
vi.mock("./recovery.js");

test("the ops barrel exposes exactly the report and recovery entry points", () => {
  expect(Object.keys(ops).sort()).toEqual([
    "OPS_ACTIONS",
    "checkRecovery",
    "loadRecovery",
    "opsReport",
  ]);
  expect(ops.OPS_ACTIONS).toBe(OPS_ACTIONS);
  expect(ops.opsReport).toBe(opsReport);
  expect(ops.loadRecovery).toBe(loadRecovery);
  expect(ops.checkRecovery).toBe(checkRecovery);
});
