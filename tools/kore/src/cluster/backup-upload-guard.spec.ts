import { expect, test } from "vitest";
import {
  DEFAULT_LEDGER_RESERVE_BYTES,
  DEFAULT_UPLOAD_LIMIT_BYTES,
  checkUpload,
} from "./backup-upload-guard.js";

test("an upload whose total is under the limit is allowed", () => {
  expect(
    checkUpload({
      listedBytes: 4_000_000_000,
      dumpBytes: 1_000_000_000,
      limitBytes: 9_000_000_000,
      reserveBytes: 500_000_000,
    }),
  ).toEqual({ allowed: true });
});

test("an upload whose total equals the limit is allowed", () => {
  expect(
    checkUpload({
      listedBytes: 7_500_000_000,
      dumpBytes: 1_000_000_000,
      limitBytes: 9_000_000_000,
      reserveBytes: 500_000_000,
    }),
  ).toEqual({ allowed: true });
});

test("an upload whose total is over the limit is refused with the total and the limit named", () => {
  expect(
    checkUpload({
      listedBytes: 8_000_000_000,
      dumpBytes: 1_000_000_000,
      limitBytes: 9_000_000_000,
      reserveBytes: 500_000_000,
    }),
  ).toEqual({
    allowed: false,
    message:
      "the backup buckets of the account hold 8000000000 bytes; this dump of 1000000000 bytes and the stage-ledger reserve of 500000000 bytes make 9500000000 bytes, over the limit of 9000000000 bytes, so the upload is refused; only objects past the 13-day bucket lock can be removed; a limit above the free 10 GB costs money, so ask the owner before raising it",
  });
});

test("the limit is 9 GB and the reserve 500 MB when none is configured", () => {
  expect(DEFAULT_UPLOAD_LIMIT_BYTES).toBe(9_000_000_000);
  expect(DEFAULT_LEDGER_RESERVE_BYTES).toBe(500_000_000);
  expect(checkUpload({ listedBytes: 8_500_000_000, dumpBytes: 0 })).toEqual({
    allowed: true,
  });
  expect(
    checkUpload({ listedBytes: 8_500_000_000, dumpBytes: 1 }),
  ).toMatchObject({
    allowed: false,
  });
});

test("a configured limit and reserve replace the defaults", () => {
  expect(
    checkUpload({
      listedBytes: 1_000,
      dumpBytes: 900,
      limitBytes: 2_500,
      reserveBytes: 600,
    }),
  ).toEqual({ allowed: true });
  expect(
    checkUpload({
      listedBytes: 1_000,
      dumpBytes: 901,
      limitBytes: 2_500,
      reserveBytes: 600,
    }),
  ).toMatchObject({ allowed: false });
});
