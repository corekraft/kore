import { beforeEach, expect, test, vi } from "vitest";
import { featureEnabled } from "../config/index.js";
import {
  orderQueue,
  queueOrderFlag,
  type AppQueueState,
  type QueueItem,
  type QueueOrder,
} from "./delivery-queue.js";

vi.mock("../config/index.js", () => ({
  featureEnabled: vi.fn(),
}));

const environment = { features: { "app-delivery-queue": true } };
const idle: AppQueueState = { bumpInFlight: false, bumpInRevertWindow: false };
const inFlight: AppQueueState = {
  bumpInFlight: true,
  bumpInRevertWindow: false,
};
const watched: AppQueueState = {
  bumpInFlight: false,
  bumpInRevertWindow: true,
};

function item(
  kind: QueueItem["kind"],
  id: string,
  arrivedMinute: number,
  app = "payments",
): QueueItem {
  return {
    kind,
    app,
    id,
    arrivedAt: new Date(Date.UTC(2026, 11, 18, 9, arrivedMinute)),
  };
}

function nextOf(order: QueueOrder): QueueItem | undefined {
  return order.action === "ordered" ? order.next : undefined;
}

function drain(items: QueueItem[], state: AppQueueState): string[] {
  const merged: string[] = [];
  let remaining = [...items];
  for (;;) {
    const next = nextOf(orderQueue(environment, remaining, state));
    if (next === undefined) {
      return merged;
    }
    merged.push(next.id);
    remaining = remaining.filter((queued) => queued !== next);
  }
}

beforeEach(() => {
  vi.mocked(featureEnabled).mockReset();
  vi.mocked(featureEnabled).mockReturnValue(true);
});

test("queueOrderFlag names the app-delivery-queue flag", () => {
  expect(queueOrderFlag).toBe("app-delivery-queue");
});

test("a revert alone is the next item and nothing is held", () => {
  const order = orderQueue(environment, [item("revert", "r1", 1)], idle);
  expect(order).toEqual({
    action: "ordered",
    next: item("revert", "r1", 1),
    held: [],
  });
});

test("a flag-off alone is the next item and nothing is held", () => {
  const order = orderQueue(environment, [item("flag-off", "f1", 1)], idle);
  expect(order).toEqual({
    action: "ordered",
    next: item("flag-off", "f1", 1),
    held: [],
  });
});

test("a bump alone is the next item and nothing is held", () => {
  const order = orderQueue(environment, [item("bump", "b1", 1)], idle);
  expect(order).toEqual({
    action: "ordered",
    next: item("bump", "b1", 1),
    held: [],
  });
});

test("a flag-on alone with no bump in flight or watched is the next item", () => {
  const order = orderQueue(environment, [item("flag-on", "o1", 1)], idle);
  expect(order).toEqual({
    action: "ordered",
    next: item("flag-on", "o1", 1),
    held: [],
  });
});

test("a mixed arrival merges a revert, then a flag-off, then a bump, then a flag-on", () => {
  const items = [
    item("flag-on", "on", 1),
    item("bump", "bump", 2),
    item("flag-off", "off", 3),
    item("revert", "revert", 4),
  ];
  expect(drain(items, idle)).toEqual(["revert", "off", "bump", "on"]);
});

test("a flag-off that arrives in the revert window goes first and does not wait", () => {
  const items = [item("flag-on", "on", 1), item("flag-off", "off", 2)];
  const order = orderQueue(environment, items, watched);
  expect(order).toEqual({
    action: "ordered",
    next: item("flag-off", "off", 2),
    held: [
      {
        item: item("flag-on", "on", 1),
        reason: expect.stringContaining("revert window"),
      },
    ],
  });
});

test("a flag-off that arrives while a bump is in flight goes first and does not wait", () => {
  const order = orderQueue(environment, [item("flag-off", "off", 1)], inFlight);
  expect(order).toEqual({
    action: "ordered",
    next: item("flag-off", "off", 1),
    held: [],
  });
});

test("a flag-on waits while a bump is in flight, and its held reason says so", () => {
  const order = orderQueue(environment, [item("flag-on", "on", 1)], inFlight);
  expect(order).toEqual({
    action: "ordered",
    next: undefined,
    held: [
      {
        item: item("flag-on", "on", 1),
        reason: expect.stringContaining("a bump is in flight"),
      },
    ],
  });
});

test("a flag-on waits while a bump is in its revert window, and its held reason says so", () => {
  const order = orderQueue(environment, [item("flag-on", "on", 1)], watched);
  expect(order).toEqual({
    action: "ordered",
    next: undefined,
    held: [
      {
        item: item("flag-on", "on", 1),
        reason: expect.stringContaining("revert window"),
      },
    ],
  });
});

test("a held flag-on merges once the bump leaves flight and its window ends", () => {
  const items = [item("flag-on", "on", 1)];
  expect(nextOf(orderQueue(environment, items, inFlight))).toBeUndefined();
  expect(nextOf(orderQueue(environment, items, idle))).toEqual(
    item("flag-on", "on", 1),
  );
});

test("among two bumps, the earlier arrival goes first", () => {
  expect(
    drain([item("bump", "late", 5), item("bump", "early", 1)], idle),
  ).toEqual(["early", "late"]);
});

test("among two reverts, the earlier arrival goes first", () => {
  expect(
    drain([item("revert", "late", 5), item("revert", "early", 1)], idle),
  ).toEqual(["early", "late"]);
});

test("among two flag-ons, the earlier arrival goes first once nothing is in flight", () => {
  expect(
    drain([item("flag-on", "late", 5), item("flag-on", "early", 1)], idle),
  ).toEqual(["early", "late"]);
});

test("a held flag-on of one app does not hold the flag-on of another app", () => {
  const payments = orderQueue(
    environment,
    [item("flag-on", "payments-on", 1, "payments")],
    inFlight,
  );
  const search = orderQueue(
    environment,
    [item("flag-on", "search-on", 1, "search")],
    idle,
  );
  expect(nextOf(payments)).toBeUndefined();
  expect(search).toEqual({
    action: "ordered",
    next: item("flag-on", "search-on", 1, "search"),
    held: [],
  });
});

test("items that name two apps are refused, and the reason names both apps", () => {
  const order = orderQueue(
    environment,
    [item("bump", "b1", 1, "payments"), item("bump", "b2", 2, "search")],
    idle,
  );
  expect(order.action).toBe("refused");
  expect(order).toMatchObject({
    reason: expect.stringContaining("payments, search"),
  });
});

test("an empty queue has no next item and holds nothing", () => {
  expect(orderQueue(environment, [], idle)).toEqual({
    action: "ordered",
    next: undefined,
    held: [],
  });
});

test("every order is refused while app-delivery-queue is off, and the reason names the flag", () => {
  vi.mocked(featureEnabled).mockReturnValue(false);
  const order = orderQueue(environment, [item("revert", "r1", 1)], idle);
  expect(order.action).toBe("refused");
  expect(order).toMatchObject({
    reason: expect.stringContaining("app-delivery-queue"),
  });
  expect(order).not.toHaveProperty("next");
});

test("the order reads only app-delivery-queue from the environment", () => {
  orderQueue(environment, [item("bump", "b1", 1)], idle);
  expect(featureEnabled).toHaveBeenCalledOnce();
  expect(featureEnabled).toHaveBeenCalledWith(
    environment,
    "app-delivery-queue",
  );
});
