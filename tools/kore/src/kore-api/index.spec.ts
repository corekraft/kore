import { expect, test } from "vitest";
import * as kore from "./index.js";

test("exports attachmentEnabled, serviceStatusCommand and memoryAsyncStore as functions", () => {
  expect(typeof kore.attachmentEnabled).toBe("function");
  expect(typeof kore.serviceStatusCommand).toBe("function");
  expect(typeof kore.memoryAsyncStore).toBe("function");
});

test("exports attachmentGate as a function, the one gate that the app's converge calls", () => {
  expect(typeof kore.attachmentGate).toBe("function");
});

test("exports attachmentFlag as the flag name kore-api-attachment, which the app's converge reads", () => {
  expect(kore.attachmentFlag).toBe("kore-api-attachment");
});

test("exports no value beyond attachmentEnabled, attachmentFlag, attachmentGate, memoryAsyncStore and serviceStatusCommand", () => {
  expect(Object.keys(kore).sort()).toEqual([
    "attachmentEnabled",
    "attachmentFlag",
    "attachmentGate",
    "memoryAsyncStore",
    "serviceStatusCommand",
  ]);
});
