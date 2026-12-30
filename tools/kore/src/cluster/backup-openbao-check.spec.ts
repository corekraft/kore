import { gzipSync } from "node:zlib";
import { expect, test } from "vitest";
import {
  assertArmoredAge,
  assertCompleteSnapshot,
} from "./backup-openbao-check.js";
import {
  completeEntries,
  snapshotOf,
  tarOf,
} from "./backup-openbao-snapshot.fixtures.js";

const GZIP =
  "OpenBao returned a snapshot that is not a complete gzip stream, so nothing was encrypted or stored; read the snapshot again, and check that no proxy cut it";
const TAR =
  "OpenBao returned a snapshot whose tar archive is cut or damaged, so nothing was encrypted or stored; read the snapshot again, and check that no proxy cut it";
const ARMOR =
  "age did not return an armored age file, so nothing was stored; check the age binary of the kore-backup image";

const BEGIN = "-----BEGIN AGE ENCRYPTED FILE-----";
const END = "-----END AGE ENCRYPTED FILE-----";

test("a complete snapshot, a gzip stream of a tar with the four files of OpenBao's archive, is accepted", () => {
  expect(() => assertCompleteSnapshot(snapshotOf())).not.toThrow();
});

test("bytes that are not gzip are refused, and the refusal says that nothing was encrypted or stored", () => {
  expect(() => assertCompleteSnapshot(Buffer.from("not a snapshot"))).toThrow(
    GZIP,
  );
});

test("a snapshot whose gzip stream is cut short is refused as not complete", () => {
  const whole = snapshotOf();
  expect(() =>
    assertCompleteSnapshot(whole.subarray(0, whole.length - 20)),
  ).toThrow(GZIP);
});

test("a tar cut short inside a file, or with no end marker, is refused as cut", () => {
  const tar = tarOf(completeEntries());
  expect(() => assertCompleteSnapshot(gzipSync(tar.subarray(0, 700)))).toThrow(
    TAR,
  );
  expect(() =>
    assertCompleteSnapshot(gzipSync(tar.subarray(0, tar.length - 1024))),
  ).toThrow(TAR);
});

test("a tar whose header checksum does not match is refused as damaged", () => {
  const tar = tarOf(completeEntries());
  tar[0] = tar[0]! ^ 0x01;
  expect(() => assertCompleteSnapshot(gzipSync(tar))).toThrow(TAR);
});

test("a snapshot with no SHA256SUMS.sealed is refused, and the message names the missing file", () => {
  const entries = completeEntries().filter(
    ({ name }) => name !== "SHA256SUMS.sealed",
  );
  expect(() => assertCompleteSnapshot(snapshotOf(entries))).toThrow(
    "OpenBao returned a snapshot with no SHA256SUMS.sealed, so nothing was encrypted or stored; read the snapshot again, and check that it is a Raft snapshot of OpenBao",
  );
});

test("a snapshot whose SHA256SUMS.sealed is empty is refused, and the message names the empty file", () => {
  const entries = completeEntries().map((entry) =>
    entry.name === "SHA256SUMS.sealed"
      ? { ...entry, body: Buffer.alloc(0) }
      : entry,
  );
  expect(() => assertCompleteSnapshot(snapshotOf(entries))).toThrow(
    "OpenBao returned a snapshot whose SHA256SUMS.sealed is empty, so nothing was encrypted or stored; read the snapshot again",
  );
});

test("an armored age file, which begins and ends with the age lines, is accepted", () => {
  const armored = [BEGIN, "made-up body", END, ""].join("\n");
  expect(() => assertArmoredAge(armored)).not.toThrow();
});

test("text that is not an armored age file is refused, and the message says that nothing was stored", () => {
  expect(() => assertArmoredAge("junk")).toThrow(ARMOR);
});

test("an armored age file cut before its end line is refused", () => {
  expect(() =>
    assertArmoredAge([BEGIN, "made-up body", ""].join("\n")),
  ).toThrow(ARMOR);
});
