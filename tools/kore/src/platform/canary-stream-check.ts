export const CANARY_STREAM_MINIMUM_MS = 120_000;

export type CanaryStreamInput = {
  firstByteAt: number | null;
  lastByteAt: number | null;
  closeReason: string;
};

export type CanaryStreamResult = {
  passed: boolean;
  durationMs: number | null;
  lastByteAt: number | null;
  closeReason: string;
  message: string;
};

export function checkCanaryStream(
  input: CanaryStreamInput,
): CanaryStreamResult {
  const { firstByteAt, lastByteAt, closeReason } = input;
  if (firstByteAt === null || lastByteAt === null) {
    return {
      passed: false,
      durationMs: null,
      lastByteAt: null,
      closeReason,
      message: "The stream failed: no byte arrived on it.",
    };
  }
  const durationMs = lastByteAt - firstByteAt;
  const passed = durationMs >= CANARY_STREAM_MINIMUM_MS;
  return {
    passed,
    durationMs,
    lastByteAt,
    closeReason,
    message: passed
      ? `The stream passed: it lasted ${durationMs} ms, at least ${CANARY_STREAM_MINIMUM_MS} ms.`
      : `The stream failed: it lasted ${durationMs} ms, under ${CANARY_STREAM_MINIMUM_MS} ms.`,
  };
}
