import { expect, it } from "vitest";
import type { LedgerEvent } from "../ledger/index.js";
import { activationsOf, closesOf, reopensOf } from "./ladder-reads.js";

const activation = (label: string, occurredAt: string) =>
  ({ kind: "flag.activated", label, occurredAt }) as unknown as LedgerEvent;

it("reads each flag.activated label as its flag and environment, with when it landed", () => {
  expect(
    activationsOf([
      activation("kb.health@kore-vps", CLOSED_AT),
      activation("kb.health@kore-local", REOPENED_AT),
    ]),
  ).toEqual(
    new Map([
      [
        "kb.health",
        [
          { environment: "kore-vps", at: new Date(CLOSED_AT) },
          { environment: "kore-local", at: new Date(REOPENED_AT) },
        ],
      ],
    ]),
  );
});

it("leaves out an event that is not a flag activation, and a label that names no environment", () => {
  expect(
    activationsOf([
      event("issue.closed", 2343, CLOSED_AT),
      activation("kb.health", CLOSED_AT),
      activation("@kore-vps", CLOSED_AT),
    ]),
  ).toEqual(new Map());
});

const LISTED = new Set([2343]);
const CLOSED_AT = "2026-12-01T10:00:00.000Z";
const LATER_CLOSE_AT = "2026-12-07T10:00:00.000Z";
const REOPENED_AT = "2026-12-03T09:00:00.000Z";

const event = (kind: string, number: number, occurredAt: string): LedgerEvent =>
  ({
    id: `github:${kind}:${number}:${occurredAt}`,
    source: "github",
    kind,
    number,
    occurredAt,
  }) as unknown as LedgerEvent;

it("reads each reopen of a listed issue with when it landed, and leaves out a reopen of an issue no listed item is", () => {
  const reopens = reopensOf(
    [
      event("issue.reopened", 2343, REOPENED_AT),
      event("issue.reopened", 9999, REOPENED_AT),
    ],
    LISTED,
  );

  expect(reopens).toEqual([{ number: 2343, at: new Date(REOPENED_AT) }]);
});

it("reads no reopens from events that hold no reopen of a listed issue", () => {
  expect(reopensOf([event("issue.closed", 2343, CLOSED_AT)], LISTED)).toEqual(
    [],
  );
});

it("reads the first close the ledger recorded for each listed issue, and leaves out an issue no listed item is", () => {
  const closes = closesOf(
    [
      event("issue.closed", 2343, LATER_CLOSE_AT),
      event("issue.closed", 2343, CLOSED_AT),
      event("issue.closed", 9999, CLOSED_AT),
    ],
    LISTED,
  );

  expect(closes).toEqual(new Map([[2343, new Date(CLOSED_AT)]]));
});

it("reads no closes from events that hold no close of a listed issue", () => {
  expect(
    closesOf([event("issue.reopened", 2343, REOPENED_AT)], LISTED),
  ).toEqual(new Map());
});
