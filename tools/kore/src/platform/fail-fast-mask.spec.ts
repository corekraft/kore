import { beforeEach, expect, test, vi } from "vitest";
import { isSensitiveName } from "../runtime/index.js";
import { maskLogText } from "./fail-fast-mask.js";

vi.mock("../runtime/index.js", () => ({
  isSensitiveName: vi.fn(),
  redactionMarker: "<redacted>",
}));

const sensitive = /password|secret|token|key/i;

const password = ["hun", "ter2"].join("");
const userinfo = ["app", password].join(":");
const token = ["abc", "123"].join("");
const bearer = ["hdr0", "body1", "sig2"].join(".");
const basic = Buffer.from(userinfo).toString("base64");

const pair = (key: string, separator: string, value: string): string =>
  [key, value].join(separator);

beforeEach(() => {
  vi.mocked(isSensitiveName).mockImplementation((name) => sensitive.test(name));
});

test("an email address in a log line is replaced by the redaction marker", () => {
  expect(maskLogText("sent to ops@example.com")).toBe("sent to <redacted>");
});

test("the password in a URL's userinfo is replaced, and the host stays readable", () => {
  expect(
    maskLogText(`connect postgres://${userinfo}@db.internal:5432/kore`),
  ).toBe("connect postgres://<redacted>@db.internal:5432/kore");
});

test("the value of a sensitive key after = is replaced, and the rest of the line stays", () => {
  expect(
    maskLogText(`${pair("DATABASE_PASSWORD", "=", password)} started`),
  ).toBe("DATABASE_PASSWORD=<redacted> started");
});

test("the value of a quoted sensitive JSON key is replaced inside its quotes", () => {
  expect(maskLogText(`{"token": "${token}", "name": "x"}`)).toBe(
    '{"token": "<redacted>", "name": "x"}',
  );
});

test("a bearer credential after its header name is replaced", () => {
  expect(maskLogText(`Authorization: Bearer ${bearer}`)).toBe(
    "Authorization: Bearer <redacted>",
  );
});

test("a basic credential after its header name is replaced", () => {
  expect(maskLogText(`Basic ${basic}`)).toBe("Basic <redacted>");
});

test("a sensitive word that is not a key, such as a Postgres auth failure, stays readable", () => {
  expect(
    maskLogText('FATAL: password authentication failed for user "app"'),
  ).toBe('FATAL: password authentication failed for user "app"');
});

test("a permission denial on CREATE DATABASE stays readable", () => {
  expect(maskLogText("ERROR: permission denied for CREATE DATABASE")).toBe(
    "ERROR: permission denied for CREATE DATABASE",
  );
});

test("the kubectl prefix of a log line stays readable", () => {
  expect(
    maskLogText(
      "[pod/backstage-1/backstage] listen tcp :5001: bind: address already in use",
    ),
  ).toBe(
    "[pod/backstage-1/backstage] listen tcp :5001: bind: address already in use",
  );
});

test("a sensitive pair nested under a key that is not sensitive is replaced", () => {
  expect(maskLogText(pair("error: DB_PASSWORD", "=", password))).toBe(
    "error: DB_PASSWORD=<redacted>",
  );
  expect(maskLogText(pair("env: token", "=", token))).toBe(
    "env: token=<redacted>",
  );
  expect(maskLogText(pair("ERROR: token", ": ", token))).toBe(
    "ERROR: token: <redacted>",
  );
  expect(maskLogText(pair("INFO: DB_PASSWORD", " = ", password))).toBe(
    "INFO: DB_PASSWORD = <redacted>",
  );
  expect(maskLogText(pair("msg: password", ": ", password))).toBe(
    "msg: password: <redacted>",
  );
});

test("a sensitive pair inside a URL's query or a quoted value is replaced", () => {
  expect(
    maskLogText(
      `connect postgres://db/kore?${pair("password", "=", password)}`,
    ),
  ).toBe("connect postgres://db/kore?password=<redacted>");
  expect(maskLogText(`msg="login ${pair("password", "=", password)}"`)).toBe(
    'msg="login password=<redacted>"',
  );
});

test("the password in a URL with an empty user name is replaced", () => {
  expect(maskLogText(`redis://:${password}@redis:6379`)).toBe(
    "redis://<redacted>@redis:6379",
  );
});

test("each line is masked on its own, and the line breaks stay", () => {
  expect(
    maskLogText(
      `${pair("password", "=", "a")}\nERROR: permission denied for CREATE DATABASE`,
    ),
  ).toBe("password=<redacted>\nERROR: permission denied for CREATE DATABASE");
});
