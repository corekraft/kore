import { expect, test } from "vitest";
import {
  acmeBilling,
  acmeBillingRotated,
  acmeCaller,
  consumers,
  fakeStore,
  requestA,
  requestB,
  writerFor,
} from "./suborg-api-token-write-support.js";

const aheadMessage = (current: number, expected: number) =>
  `The expected version of API token billing-sync of suborg acme is ${expected}, which is above its current version ${current}, so rotate wrote nothing. Read the current version with find, then retry at that version.`;

const noRoll = { consumers, rollUnlessOlder: async () => undefined };

test("rotate with an expected version above the current one says that it is ahead, to read the version with find, on the write path and on the resume path", async () => {
  const fake = fakeStore();
  const writer = writerFor(fake);
  await writer.keep(acmeCaller, acmeBilling, requestA);
  const ahead = (requestId: string) =>
    writer.rotate(acmeCaller, acmeBillingRotated, requestId, 5, noRoll);
  await expect(ahead(requestB)).rejects.toThrow(new Error(aheadMessage(1, 5)));
  await writer.rotate(acmeCaller, acmeBillingRotated, requestB, 1, noRoll);
  await expect(ahead(requestB)).rejects.toThrow(new Error(aheadMessage(2, 5)));
  expect(fake.writes).toHaveLength(2);
});
