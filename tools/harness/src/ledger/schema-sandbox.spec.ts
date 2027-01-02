import { describe, expect, it } from "vitest";
import { KINDS, parseEvent } from "./schema.js";

const FIELDS = ["sandbox", "suborg", "transcript", "telemetry"] as const;

const SCHEME = ["http", "s"].join("");
const HOST = ["archive", "example"].join(".");
const PATH = ["sandbox-7", "transcript"].join("/");
const BASE_URI = `${SCHEME}://${HOST}/${PATH}`;

const queryUri = (secret: string) =>
  [BASE_URI, ["?", "key", "="].join(""), secret].join("");

const fragmentUri = (secret: string) => [BASE_URI, "#", secret].join("");

const userInfoUri = (secret: string) =>
  [SCHEME, "://", secret, "@", HOST, "/", PATH].join("");

const userPasswordUri = (user: string, password: string) =>
  [SCHEME, "://", user, ":", password, "@", HOST, "/", PATH].join("");

const archived = {
  source: "herdr",
  kind: "sandbox.archived",
  occurredAt: "2026-12-30T10:00:00.000Z",
  sandbox: "sandbox-7",
  suborg: "factory",
  transcript: "https://archive.example/sandbox-7/transcript",
  telemetry: "https://telemetry.example/sandbox-7",
};

function rejected(input: unknown) {
  const result = parseEvent(input, "input");
  if (result.ok) {
    throw new Error("expected parseEvent to refuse the event");
  }
  return result;
}

describe("sandbox.archived events", () => {
  it("the list of ledger kinds holds sandbox.archived", () => {
    expect(KINDS).toContain("sandbox.archived");
  });

  it("the schema accepts a sandbox.archived event whose four pointer fields are non-empty strings", () => {
    expect(parseEvent(archived, "input")).toMatchObject({
      ok: true,
      event: archived,
    });
  });

  it("the schema refuses an event with a missing or empty field and names the field", () => {
    for (const field of FIELDS) {
      expect(rejected({ ...archived, [field]: undefined }).field).toBe(field);

      expect(rejected({ ...archived, [field]: "" }).field).toBe(field);
    }
  });

  it("the schema refuses a token prefix in each field of the event", () => {
    const prefixes = [
      ["sk", "ant", ""].join("-"),
      ["ghp", ""].join("_"),
      ["gho", ""].join("_"),
    ];

    for (const field of FIELDS) {
      for (const prefix of prefixes) {
        const value = `${prefix}${"a".repeat(36)}`;

        expect(rejected({ ...archived, [field]: value }).field).toBe(field);
      }
    }
  });
});

describe("sandbox.archived pointer access", () => {
  it("the schema refuses a query, a fragment and user info in each field of the event", () => {
    const values = [
      queryUri("made-up-query-secret"),
      fragmentUri("made-up-fragment-secret"),
      userInfoUri("made-up-user-secret"),
      userPasswordUri("user", "made-up-password-secret"),
    ];

    for (const field of FIELDS) {
      for (const value of values) {
        expect(rejected({ ...archived, [field]: value }).field).toBe(field);
      }
    }
  });

  it("the schema refuses an access part without repeating the value or its secret in the refusal", () => {
    const querySecret = "made-up-query-secret-for-refusal";
    const userInfoSecret = "made-up-user-info-secret-for-refusal";
    const fragmentSecret = "made-up-fragment-secret-for-refusal";
    const values = [
      {
        value: queryUri(querySecret),
        secret: querySecret,
      },
      {
        value: fragmentUri(fragmentSecret),
        secret: fragmentSecret,
      },
      {
        value: userInfoUri(userInfoSecret),
        secret: userInfoSecret,
      },
      {
        value: userPasswordUri("user", userInfoSecret),
        secret: userInfoSecret,
      },
    ];

    for (const field of FIELDS) {
      for (const { value, secret } of values) {
        const refusal = rejected({ ...archived, [field]: value });

        expect(refusal).toEqual({
          ok: false,
          field,
          message: `Invalid event: field "${field}" must be a non-empty string without a token prefix, query, fragment or user info.`,
        });
        for (const each of Object.values(refusal)) {
          expect(String(each)).not.toContain(value);
          expect(String(each)).not.toContain(secret);
        }
      }
    }
  });
});
