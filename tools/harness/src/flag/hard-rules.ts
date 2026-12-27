export interface EvaluationError {
  group: "treated" | "control";
  kind: string;
}

export interface HardRuleInput {
  stage: number;
  percentage: number | null;
  treated_users: number;
  control_users: number;
  treated_bad_users: number;
  control_bad_users: number;
  evaluation_errors: EvaluationError[];
}

export type HardRuleVerdict = "refuted" | "inconclusive";

export interface HardRuleChecks {
  evaluation_error: "passed" | "failed";
  no_data: "passed" | "waits";
  sample_ratio: "not applicable" | "not testable" | "passed" | "failed";
}

export interface HardRuleResult {
  verdict: HardRuleVerdict;
  checks: HardRuleChecks;
  pValue: number | null;
}

const FATAL_TREATED_KINDS: ReadonlySet<string> = new Set([
  "provider_fatal",
  "parse_error",
  "flag_not_found",
]);
const SAMPLE_RATIO_FIRST_STAGE = 3;
const MIN_EXPECTED_USERS = 8;
const ALPHA = 0.001;
const LOG_TIE_TOLERANCE = Math.log(1 + 1e-7);

export function computeHardRules(input: HardRuleInput): HardRuleResult {
  const evaluationError = checkEvaluationError(input.evaluation_errors);
  const sample = checkSampleRatio(input);
  const refuted = evaluationError === "failed" || sample.check === "failed";
  return {
    verdict: refuted ? "refuted" : "inconclusive",
    checks: {
      evaluation_error: evaluationError,
      no_data: input.treated_users === 0 ? "waits" : "passed",
      sample_ratio: sample.check,
    },
    pValue: sample.pValue,
  };
}

function checkEvaluationError(
  errors: EvaluationError[],
): HardRuleChecks["evaluation_error"] {
  const fatal = errors.some(
    (error) => error.group === "treated" && FATAL_TREATED_KINDS.has(error.kind),
  );
  return fatal ? "failed" : "passed";
}

interface SampleRatio {
  check: HardRuleChecks["sample_ratio"];
  pValue: number | null;
}

function checkSampleRatio(input: HardRuleInput): SampleRatio {
  const { stage, percentage } = input;
  if (stage < SAMPLE_RATIO_FIRST_STAGE || percentage === null) {
    return { check: "not applicable", pValue: null };
  }
  const treated = input.treated_users;
  const total = treated + input.control_users;
  const expectedTreated = (total * percentage) / 100;
  const expectedControl = (total * (100 - percentage)) / 100;
  if (
    expectedTreated < MIN_EXPECTED_USERS ||
    expectedControl < MIN_EXPECTED_USERS
  ) {
    return { check: "not testable", pValue: null };
  }
  const pValue = twoSidedBinomialP(treated, total, percentage / 100);
  return { check: pValue <= ALPHA ? "failed" : "passed", pValue };
}

function twoSidedBinomialP(x: number, n: number, p: number): number {
  const logPmf = binomialLogPmf(n, p);
  const mean = n * p;
  if (x === mean) {
    return 1;
  }
  const threshold = logPmf[x]! + LOG_TIE_TOLERANCE;
  if (x < mean) {
    const upperCount = countWithin(logPmf, Math.ceil(mean), n, threshold);
    return (
      massBetween(logPmf, 0, x) + massBetween(logPmf, n - upperCount + 1, n)
    );
  }
  const lowerCount = countWithin(logPmf, 0, Math.floor(mean), threshold);
  return massBetween(logPmf, 0, lowerCount - 1) + massBetween(logPmf, x, n);
}

function binomialLogPmf(n: number, p: number): number[] {
  const logFactorial = logFactorials(n);
  const logP = Math.log(p);
  const logQ = Math.log1p(-p);
  return Array.from({ length: n + 1 }, (_, k) => {
    const logChoose =
      logFactorial[n]! - logFactorial[k]! - logFactorial[n - k]!;
    return logChoose + k * logP + (n - k) * logQ;
  });
}

function logFactorials(n: number): number[] {
  const table = [0];
  for (let k = 1; k <= n; k += 1) {
    table.push(table[k - 1]! + Math.log(k));
  }
  return table;
}

function countWithin(
  logPmf: readonly number[],
  from: number,
  to: number,
  threshold: number,
): number {
  let count = 0;
  for (let k = from; k <= to; k += 1) {
    if (logPmf[k]! <= threshold) {
      count += 1;
    }
  }
  return count;
}

function massBetween(
  logPmf: readonly number[],
  from: number,
  to: number,
): number {
  let mass = 0;
  const last = Math.min(to, logPmf.length - 1);
  for (let k = Math.max(from, 0); k <= last; k += 1) {
    mass += Math.exp(logPmf[k]!);
  }
  return mass;
}
