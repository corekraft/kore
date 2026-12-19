import { expect, test } from "vitest";
import { memoryCredentials } from "./credential.js";

test("a credential issued is valid until it is revoked", () => {
  const credentials = memoryCredentials();
  const id = credentials.issue();
  expect(credentials.isValid(id)).toBe(true);
  credentials.revoke(id);
  expect(credentials.isValid(id)).toBe(false);
});

test("each issued credential gets its own id", () => {
  const credentials = memoryCredentials();
  expect(credentials.issue()).not.toBe(credentials.issue());
});

test("a rotation keeps both credentials valid until the new one is marked in use", () => {
  const credentials = memoryCredentials();
  const oldId = credentials.issue();
  const newId = credentials.issue();
  expect(credentials.isValid(oldId)).toBe(true);
  expect(credentials.isValid(newId)).toBe(true);
  credentials.markInUse(newId);
  expect(credentials.isValid(oldId)).toBe(false);
  expect(credentials.isValid(newId)).toBe(true);
});

test("marking one credential in use revokes every other valid credential", () => {
  const credentials = memoryCredentials();
  const first = credentials.issue();
  const second = credentials.issue();
  const third = credentials.issue();
  credentials.markInUse(second);
  expect(credentials.isValid(first)).toBe(false);
  expect(credentials.isValid(second)).toBe(true);
  expect(credentials.isValid(third)).toBe(false);
});

test("a second revoke of the same credential changes nothing", () => {
  const credentials = memoryCredentials();
  const oldId = credentials.issue();
  const newId = credentials.issue();
  credentials.markInUse(newId);
  credentials.revoke(oldId);
  expect(credentials.isValid(oldId)).toBe(false);
  expect(credentials.isValid(newId)).toBe(true);
});

test("retrying the mark in use of the credential already in use revokes nothing issued since", () => {
  const credentials = memoryCredentials();
  const inUse = credentials.issue();
  credentials.markInUse(inUse);
  const issuedSince = credentials.issue();
  credentials.markInUse(inUse);
  expect(credentials.isValid(inUse)).toBe(true);
  expect(credentials.isValid(issuedSince)).toBe(true);
});

test("refuses to mark in use a credential that was revoked, and the error says what to do", () => {
  const credentials = memoryCredentials();
  const oldId = credentials.issue();
  const newId = credentials.issue();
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

test("the calls that change a credential return nothing", () => {
  const credentials = memoryCredentials();
  const id = credentials.issue();
  expect(credentials.markInUse(id)).toBeUndefined();
  expect(credentials.revoke(id)).toBeUndefined();
});
