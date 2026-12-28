import { expect, test } from "vitest";
import { codeWayFiles } from "./code-way.js";

test("the listed ticket may change exactly the relay and its test", () => {
  expect(codeWayFiles(9304)).toEqual([
    "apps/agent-runtime/image/relay.py",
    "apps/agent-runtime/image/test_relay.py",
  ]);
});

test("a ticket with no code way has no listed files", () => {
  expect(codeWayFiles(1234)).toBeUndefined();
});
