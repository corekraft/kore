import { expect, test } from "vitest";
import {
  acmeBilling,
  acmeBillingNewer,
  acmeBillingRotated,
  acmeCaller,
  consumers,
  fakeStore,
  globexCaller,
  requestA,
  requestB,
  writerFor,
} from "./suborg-api-token-write-support.js";

const requestC = "9e4d2b71-0a3c-4f5e-8b6d-1c7a2e9f0b35";
const jobs = ["billing-job", "billing-report-job"];

const newerMessage =
  "A newer version of API token billing-sync of suborg acme exists, so rotate wrote nothing. Send again only if this value is still the newest token, and read the current version first with find.";

function consumerFleet(failOn?: string) {
  const markers = new Map<string, number>();
  const changes: string[] = [];
  const rollUnlessOlder = async (consumer: string, version: number) => {
    if (consumer === failOn) {
      throw new Error(`consumer ${consumer} did not answer`);
    }
    const held = markers.get(consumer);
    if (held !== undefined && version < held) {
      return;
    }
    if (held !== version) {
      markers.set(consumer, version);
      changes.push(consumer);
    }
  };
  return { rollUnlessOlder, markers, changes };
}

const rolls = (fleet: ReturnType<typeof consumerFleet>) => ({
  consumers,
  rollUnlessOlder: fleet.rollUnlessOlder,
});

test("rotate writes the new value under its request ID at the expected version, then rolls each consumer of the token", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  const fleet = consumerFleet();
  const result = await writerFor(fake).rotate(
    acmeCaller,
    acmeBillingRotated,
    requestB,
    1,
    rolls(fleet),
  );
  expect(result).toEqual({
    version: 2,
    resumed: false,
    rolled: jobs,
    failed: [],
  });
  expect(fake.writes.at(-1)).toEqual({
    suborg: "acme",
    name: "billing-sync",
    value: acmeBillingRotated.value,
    requestId: requestB,
  });
  expect([...fleet.markers]).toEqual([
    ["billing-job", 2],
    ["billing-report-job", 2],
  ]);
  expect(fake.logs.join("\n")).not.toContain(acmeBillingRotated.value);
});

test("a second roll at one version changes nothing", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  const fleet = consumerFleet();
  await writer.rotate(
    acmeCaller,
    acmeBillingRotated,
    requestB,
    1,
    rolls(fleet),
  );
  const second = await writer.rotate(
    acmeCaller,
    acmeBillingRotated,
    requestB,
    1,
    rolls(fleet),
  );
  expect(second).toMatchObject({ version: 2, resumed: true, rolled: jobs });
  expect(fake.writes).toHaveLength(2);
  expect(fleet.changes).toHaveLength(2);
});

test("a failed roll stays visible, and a run with the same request ID skips the write and finishes the roll", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  const failing = consumerFleet("billing-job");
  const first = await writer.rotate(
    acmeCaller,
    acmeBillingRotated,
    requestB,
    1,
    rolls(failing),
  );
  expect(first.rolled).toEqual(["billing-report-job"]);
  expect(first.failed.map((item) => item.consumer)).toEqual(["billing-job"]);
  expect(fake.logs.join("\n")).toContain("Consumer billing-job did not roll");
  expect(fake.logs.join("\n")).toContain(
    "Run rotate again with the same request ID and the same expected version.",
  );
  const retry = consumerFleet();
  const second = await writer.rotate(
    acmeCaller,
    acmeBillingRotated,
    requestB,
    1,
    rolls(retry),
  );
  expect(second).toEqual({
    version: 2,
    resumed: true,
    rolled: jobs,
    failed: [],
  });
  expect(fake.writes).toHaveLength(2);
  expect([...retry.markers]).toEqual([
    ["billing-job", 2],
    ["billing-report-job", 2],
  ]);
});

test("a send late, at an expected version behind the newest one, is refused and rolls nothing", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  await writer.rotate(
    acmeCaller,
    acmeBillingRotated,
    requestB,
    1,
    rolls(consumerFleet()),
  );
  const fleet = consumerFleet();
  await expect(
    writer.rotate(acmeCaller, acmeBillingNewer, requestC, 1, rolls(fleet)),
  ).rejects.toThrow(new Error(newerMessage));
  expect(fleet.changes).toEqual([]);
  expect(fake.writes).toHaveLength(2);
});

test("a late roll of an older run cannot move a consumer back to its older version", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  const fleet = consumerFleet();
  let newerRunSent = false;
  const lateRollout = {
    consumers,
    rollUnlessOlder: async (consumer: string, version: number) => {
      if (!newerRunSent) {
        newerRunSent = true;
        await writer.rotate(
          acmeCaller,
          acmeBillingNewer,
          requestC,
          2,
          rolls(fleet),
        );
      }
      return fleet.rollUnlessOlder(consumer, version);
    },
  };
  const older = await writer.rotate(
    acmeCaller,
    acmeBillingRotated,
    requestB,
    1,
    lateRollout,
  );
  expect(older).toMatchObject({ version: 2, failed: [] });
  expect([...fleet.markers]).toEqual([
    ["billing-job", 3],
    ["billing-report-job", 3],
  ]);
  expect(fake.writes.at(-1)?.value).toBe(acmeBillingNewer.value);
});

test("a repeated request ID with another value writes nothing, and rolls to the version it holds", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  await writer.rotate(
    acmeCaller,
    acmeBillingRotated,
    requestB,
    1,
    rolls(consumerFleet()),
  );
  const repeat = await writer.rotate(
    acmeCaller,
    acmeBillingNewer,
    requestB,
    1,
    rolls(consumerFleet()),
  );
  expect(repeat).toMatchObject({ version: 2, resumed: true });
  expect(fake.writes).toHaveLength(2);
  expect(fake.writes.at(-1)?.value).toBe(acmeBillingRotated.value);
});

test("a rotate resumed by its request ID says in its log that it wrote nothing, and that the version of the request ID stands", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  const roll = rolls(consumerFleet());
  await writer.rotate(acmeCaller, acmeBillingRotated, requestB, 1, roll);
  await writer.rotate(acmeCaller, acmeBillingNewer, requestB, 1, roll);
  expect(fake.logs).toContain(
    `Rotate of API token billing-sync of suborg acme wrote nothing. The version of request ID ${requestB} stands at version 2: 2 rolled, 0 failed.`,
  );
});

test("rotate refuses a token that is not kept yet, before any write and any roll", async () => {
  const fake = fakeStore();
  const fleet = consumerFleet();
  await expect(
    writerFor(fake).rotate(acmeCaller, acmeBilling, requestA, 1, rolls(fleet)),
  ).rejects.toThrow(
    new Error(
      "No API token named billing-sync is kept in suborg acme, so it cannot rotate yet. Run keep for it first, then rotate it.",
    ),
  );
  expect(fake.writes).toEqual([]);
  expect(fleet.changes).toEqual([]);
});

test("rotate refuses an expected version below 1, before the store is called", async () => {
  const fake = fakeStore();
  await expect(
    writerFor(fake).rotate(
      acmeCaller,
      acmeBilling,
      requestA,
      0,
      rolls(consumerFleet()),
    ),
  ).rejects.toThrow(
    new Error(
      "The expected version of API token billing-sync must be a whole number from 1 up, such as 2. Read the current version with find, then retry.",
    ),
  );
  expect(fake.calls).toEqual([]);
});

test("rotate needs the write role, and a caller of another suborg gets the neutral refusal", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  const writer = writerFor(fake);
  await expect(
    writer.rotate(
      { suborg: "acme", roles: ["read"] },
      acmeBillingRotated,
      requestB,
      1,
      rolls(consumerFleet()),
    ),
  ).rejects.toThrow(/write role/);
  await expect(
    writer.rotate(
      globexCaller,
      acmeBillingRotated,
      requestB,
      1,
      rolls(consumerFleet()),
    ),
  ).rejects.toThrow(/was refused/);
  expect(fake.writes).toHaveLength(1);
});

test("a rotate that OpenBao refuses for another reason carries no token value", async () => {
  const fake = fakeStore();
  await writerFor(fake).keep(acmeCaller, acmeBilling, requestA);
  fake.failure.write = `OpenBao echoed ${acmeBillingRotated.value} in its error`;
  const error = (await writerFor(fake)
    .rotate(acmeCaller, acmeBillingRotated, requestB, 1, rolls(consumerFleet()))
    .catch((caught: Error) => caught)) as Error;
  expect(error.message).not.toContain(acmeBillingRotated.value);
  expect(error.cause).toBeUndefined();
});
