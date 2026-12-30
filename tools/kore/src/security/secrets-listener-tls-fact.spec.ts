import { expect, test, vi } from "vitest";
import {
  firstValueMissing,
  type FirstValueFactsPort,
} from "./secrets-first-value-gate.js";
import {
  noListenerTls,
  withListenerTlsFact,
  type ListenerTlsPort,
} from "./secrets-listener-tls-fact.js";

const environment = "kore-nonprod";

const drillFactsAllHold = {
  restoreDrillPassed: true,
  snapshotJobRan: true,
  offBoxCopiesConfirmed: true,
};

function recordsReturning(facts: Record<string, boolean>): FirstValueFactsPort {
  return { read: vi.fn(async () => facts) };
}

function listenerAnswering(...answers: boolean[]): ListenerTlsPort {
  const queue = [...answers];
  return {
    read: vi.fn(async () => queue.shift() ?? false),
  };
}

test("refuses the first value while the listener answers no TLS, even when every drill fact holds", async () => {
  const port = withListenerTlsFact(
    recordsReturning(drillFactsAllHold),
    noListenerTls,
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    "listenerSpeaksTls",
  ]);
});

test("passes the gate only when every drill fact holds and the listener answers TLS", async () => {
  const port = withListenerTlsFact(
    recordsReturning(drillFactsAllHold),
    listenerAnswering(true),
  );
  expect(await firstValueMissing(port, environment)).toEqual([]);
});

test("reads the listener at each read, so a change between two writes is seen", async () => {
  const listener = listenerAnswering(false, true);
  const port = withListenerTlsFact(
    recordsReturning(drillFactsAllHold),
    listener,
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    "listenerSpeaksTls",
  ]);
  expect(await firstValueMissing(port, environment)).toEqual([]);
  expect(listener.read).toHaveBeenCalledTimes(2);
});

test("takes the TLS fact from the listener only, so a drill record that claims TLS holds no TLS fact", async () => {
  const port = withListenerTlsFact(
    recordsReturning({ ...drillFactsAllHold, listenerSpeaksTls: true }),
    noListenerTls,
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    "listenerSpeaksTls",
  ]);
});

test("names a missing drill fact next to the TLS fact when both are missing", async () => {
  const port = withListenerTlsFact(
    recordsReturning({ ...drillFactsAllHold, snapshotJobRan: false }),
    noListenerTls,
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    "snapshotJobRan",
    "listenerSpeaksTls",
  ]);
});

test("the stub answers no TLS, so the listener fact is missing until the listener ticket delivers the real reader", async () => {
  expect(await noListenerTls.read()).toBe(false);
});

test("counts the TLS fact as missing when the listener read throws, and keeps the drill facts", async () => {
  const listener: ListenerTlsPort = {
    read: vi.fn(async () => {
      throw new Error("made-up listener unreachable");
    }),
  };
  const port = withListenerTlsFact(
    recordsReturning(drillFactsAllHold),
    listener,
  );
  expect(await firstValueMissing(port, environment)).toEqual([
    "listenerSpeaksTls",
  ]);
});
