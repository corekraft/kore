import { beforeEach, expect, test, vi } from "vitest";
import { errorMessage } from "./probe.js";
import { failureAcrossBounds, isTransientApiError } from "./readiness-poll.js";

vi.mock("./probe.js");

type Attempt = (bound: string) => Promise<void>;

beforeEach(() => {
  vi.mocked(errorMessage).mockImplementation((error) =>
    error instanceof Error ? error.message : String(error),
  );
});

test("a TLS handshake timeout at the 3s bound is retried at the 15s bound, and a pass there returns no failure", async () => {
  const attempt = vi
    .fn<Attempt>()
    .mockRejectedValueOnce(
      new Error(
        "Unable to connect to the server: net/http: TLS handshake timeout",
      ),
    )
    .mockResolvedValueOnce(undefined);

  expect(await failureAcrossBounds(["3s", "15s"], attempt)).toBe(undefined);

  expect(attempt.mock.calls).toEqual([["3s"], ["15s"]]);
});

test("an i/o timeout at both bounds reports the error text of the last attempt", async () => {
  const attempt = vi
    .fn<Attempt>()
    .mockRejectedValueOnce(
      new Error("Get https://kore.internal:6443: i/o timeout"),
    )
    .mockRejectedValueOnce(
      new Error("Get https://kore.internal:6443/readyz: i/o timeout (last)"),
    );

  expect(await failureAcrossBounds(["3s", "15s"], attempt)).toBe(
    "Get https://kore.internal:6443/readyz: i/o timeout (last)",
  );

  expect(attempt.mock.calls).toEqual([["3s"], ["15s"]]);
});

test("a Forbidden error is reported at once at the 3s bound and is not retried", async () => {
  const attempt = vi
    .fn<Attempt>()
    .mockRejectedValue(
      new Error('secrets "x" is forbidden: User "kore" cannot list secrets'),
    );

  expect(await failureAcrossBounds(["3s", "15s"], attempt)).toMatch(
    /is forbidden/,
  );

  expect(attempt.mock.calls).toEqual([["3s"]]);
});

test("a healthy wait passes at the 3s bound on its first attempt, with no retry", async () => {
  const attempt = vi.fn<Attempt>().mockResolvedValue(undefined);

  expect(await failureAcrossBounds(["3s", "15s"], attempt)).toBe(undefined);

  expect(attempt.mock.calls).toEqual([["3s"]]);
});

test.each([
  "The connection to the server 10.0.0.1:6443 was refused - did you specify the right host or port?",
  "dial tcp 10.0.0.1:6443: connect: connection refused",
  "Unable to connect to the server: dial tcp 10.0.0.1:6443",
  "Unable to connect to the server: EOF",
  "previous attempt: EOF",
  "net/http: TLS handshake timeout",
  "the server responded with ServiceUnavailable (503)",
  "Get https://kore.internal:6443/readyz: i/o timeout",
  "Get https://kore.internal:6443/readyz: context deadline exceeded (Client.Timeout exceeded while awaiting headers)",
  "error: timed out waiting for the condition on deployment/web",
])("a transient API error is recognised: %s", (message) => {
  expect(isTransientApiError(message)).toBe(true);
});

test.each([
  'secrets "x" is forbidden: User "kore" cannot list secrets',
  'Error from server (NotFound): gateways "x" not found',
  "the condition Established is not available",
])("an error that is not transient is not recognised: %s", (message) => {
  expect(isTransientApiError(message)).toBe(false);
});
