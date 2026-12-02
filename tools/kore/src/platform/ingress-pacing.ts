export const targetRateVariable = "KORE_INGRESS_TARGET_RPS";

export const rateTolerancePercent = 10;

export interface RateCheck {
  targetRequestsPerSecond: number;
  achievedRequestsPerSecond: number;
  tolerancePercent: number;
  status: "matched" | "rate_mismatch";
}

const round = (value: number, places: number): number => {
  const scale = 10 ** places;
  return Math.round(value * scale) / scale;
};

function assertPositiveRate(value: number, shown: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(
      `${targetRateVariable} must be a positive number of requests per second, got '${shown}'; unset it for the unpaced load`,
    );
  }
}

export function parseTargetRate(raw: string | undefined): number | undefined {
  if (raw === undefined || raw.trim() === "") {
    return undefined;
  }
  const value = Number(raw);
  assertPositiveRate(value, raw);
  return value;
}

export function pacingPlan(
  targetRequestsPerSecond: number,
  requestsPerRoute: number,
): { batchSize: number; batchSeconds: number } {
  assertPositiveRate(targetRequestsPerSecond, String(targetRequestsPerSecond));
  const batchSize = Math.max(
    1,
    Math.min(requestsPerRoute, Math.round(targetRequestsPerSecond)),
  );
  return { batchSize, batchSeconds: batchSize / targetRequestsPerSecond };
}

export function matchRate(target: number, achieved: number): RateCheck {
  const within =
    Math.abs(achieved - target) <= (target * rateTolerancePercent) / 100;
  return {
    targetRequestsPerSecond: target,
    achievedRequestsPerSecond: achieved,
    tolerancePercent: rateTolerancePercent,
    status: within ? "matched" : "rate_mismatch",
  };
}

export function cpuPerRequest(
  millicores: { ingress: number; ztunnel: number },
  achievedRequestsPerSecond: number,
): { ingress?: number; ztunnel?: number } {
  if (achievedRequestsPerSecond <= 0) {
    return {};
  }
  return {
    ingress: round(millicores.ingress / achievedRequestsPerSecond, 3),
    ztunnel: round(millicores.ztunnel / achievedRequestsPerSecond, 3),
  };
}
