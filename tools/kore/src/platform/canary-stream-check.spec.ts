import { expect, test } from "vitest";
import { checkCanaryStream } from "./canary-stream-check.js";

const START = 1_000_000;
const CLOSE_REASON_A = "upstream closed the stream";
const CLOSE_REASON_B = "client cancelled the stream";

function streamOf(durationMs: number, closeReason: string) {
  return {
    firstByteAt: START,
    lastByteAt: START + durationMs,
    closeReason,
  };
}

test("checkCanaryStream fails a stream that lasts 119999 milliseconds", () => {
  expect(checkCanaryStream(streamOf(119_999, CLOSE_REASON_A)).passed).toBe(
    false,
  );
});

test("checkCanaryStream passes a stream that lasts exactly 120000 milliseconds", () => {
  expect(checkCanaryStream(streamOf(120_000, CLOSE_REASON_A)).passed).toBe(
    true,
  );
});

test("checkCanaryStream passes a stream that lasts more than 120000 milliseconds", () => {
  expect(checkCanaryStream(streamOf(120_001, CLOSE_REASON_A)).passed).toBe(
    true,
  );
});

test("checkCanaryStream gives the same pass or fail result for every close reason", () => {
  for (const durationMs of [119_999, 120_000]) {
    expect(checkCanaryStream(streamOf(durationMs, CLOSE_REASON_A)).passed).toBe(
      checkCanaryStream(streamOf(durationMs, CLOSE_REASON_B)).passed,
    );
  }
});

test("checkCanaryStream returns the duration in milliseconds", () => {
  expect(checkCanaryStream(streamOf(125_000, CLOSE_REASON_A)).durationMs).toBe(
    125_000,
  );
});

test("checkCanaryStream returns the last byte time and the close reason as given", () => {
  const result = checkCanaryStream(streamOf(119_999, CLOSE_REASON_B));
  expect(result.lastByteAt).toBe(START + 119_999);
  expect(result.closeReason).toBe(CLOSE_REASON_B);
});

test("checkCanaryStream fails a stream on which no byte arrived, with null duration and last byte", () => {
  const result = checkCanaryStream({
    firstByteAt: null,
    lastByteAt: null,
    closeReason: CLOSE_REASON_A,
  });
  expect(result.passed).toBe(false);
  expect(result.durationMs).toBeNull();
  expect(result.lastByteAt).toBeNull();
  expect(result.closeReason).toBe(CLOSE_REASON_A);
});

test("checkCanaryStream says in its message that no byte arrived", () => {
  const result = checkCanaryStream({
    firstByteAt: null,
    lastByteAt: null,
    closeReason: CLOSE_REASON_A,
  });
  expect(result.message).toContain("no byte arrived");
});
