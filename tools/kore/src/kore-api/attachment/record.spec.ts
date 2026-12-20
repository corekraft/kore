import { expect, test } from "vitest";
import { move, type AttachmentRecord } from "./record.js";

const pending: AttachmentRecord = {
  member: "orders",
  memberKind: "service",
  environment: "prod",
  product: "flags",
  state: "pending",
  withdrawWanted: false,
};

const withdrawn: AttachmentRecord = { ...pending, state: "withdrawn" };

test("moves pending to attached, and repeating that move leaves one result, attached", () => {
  const first = move(pending, "attached");
  if (!first.ok) {
    throw new Error(first.reason);
  }
  const repeat = move(first.record, "attached");
  if (!repeat.ok) {
    throw new Error(repeat.reason);
  }
  expect(repeat.record.state).toBe("attached");
  expect(repeat.record).toEqual(first.record);
});

test("keeps the domain of a record when it moves to another state", () => {
  const withDomain: AttachmentRecord = { ...pending, domain: "undercurrent" };
  const result = move(withDomain, "attached");
  if (!result.ok) {
    throw new Error(result.reason);
  }
  expect(result.record).toStrictEqual({ ...withDomain, state: "attached" });
});

test("refuses to move withdrawn to attached, and the reason names the move that is allowed", () => {
  const result = move(withdrawn, "attached");
  if (result.ok) {
    throw new Error("expected withdrawn to refuse a move to attached");
  }
  expect(result.reason).toContain("withdrawn");
  expect(result.reason).toContain("pending");
});
