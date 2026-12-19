import { expect, test } from "vitest";
import { memoryCredentials } from "./credential.js";

test("a credential issued is valid until it is revoked", () => {
  const credentials = memoryCredentials();
  const id = credentials.issue("first-request");
  expect(credentials.isValid(id)).toBe(true);
  credentials.revoke(id);
  expect(credentials.isValid(id)).toBe(false);
});

test("each issued credential gets its own id", () => {
  const credentials = memoryCredentials();
  expect(credentials.issue("first-request")).not.toBe(
    credentials.issue("second-request"),
  );
});

test("calling issue twice with one requestId returns one id, not a second credential", () => {
  const credentials = memoryCredentials();
  const first = credentials.issue("one-request");
  const again = credentials.issue("one-request");
  expect(again).toBe(first);
  expect(credentials.isValid(first)).toBe(true);
});

test("a rotation keeps both credentials valid until the new one is marked in use", () => {
  const credentials = memoryCredentials();
  const oldId = credentials.issue("old-request");
  const newId = credentials.issue("new-request");
  expect(credentials.isValid(oldId)).toBe(true);
  expect(credentials.isValid(newId)).toBe(true);
  credentials.markInUse(newId);
  expect(credentials.isValid(oldId)).toBe(false);
  expect(credentials.isValid(newId)).toBe(true);
});

test("marking one credential in use revokes every other valid credential", () => {
  const credentials = memoryCredentials();
  const first = credentials.issue("first-request");
  const second = credentials.issue("second-request");
  const third = credentials.issue("third-request");
  credentials.markInUse(second);
  expect(credentials.isValid(first)).toBe(false);
  expect(credentials.isValid(second)).toBe(true);
  expect(credentials.isValid(third)).toBe(false);
});

test("a second revoke of the same credential changes nothing", () => {
  const credentials = memoryCredentials();
  const oldId = credentials.issue("old-request");
  const newId = credentials.issue("new-request");
  credentials.markInUse(newId);
  credentials.revoke(oldId);
  expect(credentials.isValid(oldId)).toBe(false);
  expect(credentials.isValid(newId)).toBe(true);
});

test("retrying the mark in use of the credential already in use revokes nothing issued since", () => {
  const credentials = memoryCredentials();
  const inUse = credentials.issue("in-use-request");
  credentials.markInUse(inUse);
  const issuedSince = credentials.issue("since-request");
  credentials.markInUse(inUse);
  expect(credentials.isValid(inUse)).toBe(true);
  expect(credentials.isValid(issuedSince)).toBe(true);
});

test("refuses to mark in use a credential that was revoked, and the error says what to do", () => {
  const credentials = memoryCredentials();
  const oldId = credentials.issue("old-request");
  const newId = credentials.issue("new-request");
  credentials.markInUse(newId);
  expect(() => credentials.markInUse(oldId)).toThrow(
    "The credential is revoked and cannot be marked in use. Call issue() and mark the new credential in use.",
  );
});

test("refuses to revoke a credential that was never issued, and the error says what to do", () => {
  const credentials = memoryCredentials();
  expect(() => credentials.revoke("not-issued")).toThrow(
    "No credential with id `not-issued`. Call issue() to get the id of a credential.",
  );
});

test("refuses to mark in use a credential that was never issued", () => {
  const credentials = memoryCredentials();
  expect(() => credentials.markInUse("not-issued")).toThrow(
    "No credential with id `not-issued`. Call issue() to get the id of a credential.",
  );
});

test("reports a credential that was never issued as not valid", () => {
  expect(memoryCredentials().isValid("not-issued")).toBe(false);
});

test("find returns the id that issue gave for the requestId", () => {
  const credentials = memoryCredentials();
  const id = credentials.issue("found-request");
  expect(credentials.find("found-request")).toBe(id);
});

test("find returns nothing for a requestId that was never issued", () => {
  expect(memoryCredentials().find("never-requested")).toBeUndefined();
});

test("find still returns the id of a credential that was revoked", () => {
  const credentials = memoryCredentials();
  const id = credentials.issue("revoked-request");
  credentials.revoke(id);
  expect(credentials.find("revoked-request")).toBe(id);
});

test("the calls that change a credential return nothing", () => {
  const credentials = memoryCredentials();
  const id = credentials.issue("only-request");
  expect(credentials.markInUse(id)).toBeUndefined();
  expect(credentials.revoke(id)).toBeUndefined();
});
