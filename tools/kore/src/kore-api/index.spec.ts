import { expect, test } from "vitest";
import * as kore from "./index.js";

test("exports attachmentEnabled, serviceStatusCommand and memoryAsyncStore as functions", () => {
  expect(typeof kore.attachmentEnabled).toBe("function");
  expect(typeof kore.serviceStatusCommand).toBe("function");
  expect(typeof kore.memoryAsyncStore).toBe("function");
});

test("exports attachmentFlag as the text kore-api-attachment", () => {
  expect(kore.attachmentFlag).toBe("kore-api-attachment");
});

test("exports no value beyond attachmentEnabled, attachmentFlag, memoryAsyncStore and serviceStatusCommand", () => {
  expect(Object.keys(kore).sort()).toEqual([
    "attachmentEnabled",
    "attachmentFlag",
    "memoryAsyncStore",
    "serviceStatusCommand",
  ]);
});
