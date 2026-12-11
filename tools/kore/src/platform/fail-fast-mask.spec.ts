import { beforeEach, expect, test, vi } from "vitest";
import { isSensitiveName } from "../runtime/index.js";
import { maskLogText } from "./fail-fast-mask.js";

vi.mock("../runtime/index.js", () => ({
  isSensitiveName: vi.fn(),
  redactionMarker: "<redacted>",
}));

const sensitive = /password|secret|token|key/i;

beforeEach(() => {
  vi.mocked(isSensitiveName).mockImplementation((name) => sensitive.test(name));
});

test("an email address in a log line is replaced by the redaction marker", () => {
  expect(maskLogText("sent to ops@example.com")).toBe("sent to <redacted>");
});

test("the password in a URL's userinfo is replaced, and the host stays readable", () => {
  expect(
    maskLogText("connect postgres://app:<secret>@db.internal:5432/kore"),
  ).toBe("connect postgres://<redacted>@db.internal:5432/kore");
});

test("the value of a sensitive key after = is replaced, and the rest of the line stays", () => {
  expect(maskLogText("DATABASE_PASSWORD=hunter2 started")).toBe(
    "DATABASE_PASSWORD=<redacted> started",
  );
});

test("the value of a quoted sensitive JSON key is replaced inside its quotes", () => {
  expect(maskLogText('{"token": "abc123", "name": "x"}')).toBe(
    '{"token": "<redacted>", "name": "x"}',
  );
});

test("a bearer credential after its header name is replaced", () => {
  expect(maskLogText("Authorization: Bearer eyJhbGciOi.payload.sig")).toBe(
    "Authorization: Bearer <redacted>",
  );
});

test("a basic credential after its header name is replaced", () => {
  expect(maskLogText("Basic dXNlcjpwYXNzd29yZA==")).toBe("Basic <redacted>");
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
  expect(maskLogText("error: DB_PASSWORD=hunter2")).toBe(
    "error: DB_PASSWORD=<redacted>",
  );
  expect(maskLogText("env: token=abc123")).toBe("env: token=<redacted>");
  expect(maskLogText("ERROR: token: abc123")).toBe("ERROR: token: <redacted>");
  expect(maskLogText("INFO: DB_PASSWORD = x")).toBe(
    "INFO: DB_PASSWORD = <redacted>",
  );
  expect(maskLogText("msg: password: hunter2")).toBe(
    "msg: password: <redacted>",
  );
});

test("a sensitive pair inside a URL's query or a quoted value is replaced", () => {
  expect(maskLogText("connect postgres://db/kore?password=<secret>")).toBe(
    "connect postgres://db/kore?password=<redacted>",
  );
  expect(maskLogText('msg="login password=hunter2"')).toBe(
    'msg="login password=<redacted>"',
  );
});

test("the password in a URL with an empty user name is replaced", () => {
  expect(maskLogText("redis://:hunter2@redis:6379")).toBe(
    "redis://<redacted>@redis:6379",
  );
});

test("each line is masked on its own, and the line breaks stay", () => {
  expect(
    maskLogText("password=a\nERROR: permission denied for CREATE DATABASE"),
  ).toBe("password=<redacted>\nERROR: permission denied for CREATE DATABASE");
});
