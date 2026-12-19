import { expect, test } from "vitest";
import * as kore from "./index.js";

test("exports attachmentEnabled, serviceStatusCommand and memoryStore as functions", () => {
  expect(typeof kore.attachmentEnabled).toBe("function");
  expect(typeof kore.serviceStatusCommand).toBe("function");
  expect(typeof kore.memoryStore).toBe("function");
});

test("exports attachmentGate as a function, the one gate that the app's converge calls", () => {
  expect(typeof kore.attachmentGate).toBe("function");
});

test("exports no value beyond those four functions", () => {
  expect(Object.keys(kore).sort()).toEqual([
    "attachmentEnabled",
    "attachmentGate",
    "memoryStore",
    "serviceStatusCommand",
  ]);
});
