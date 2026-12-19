import type { CommandContext } from "../runtime/index.js";
import { flagPath, type FlagAppWrite } from "./flag-app-client.js";
import { FAILED, optionOf, sendCall } from "./flag-app-support.js";

const STAGE_RECORD_USAGE =
  "Run `harness flag app stage-record --app <app> --flag <flag> --reason <reason> --stage <stage> --digest <digest> --verdict <verdict> --record-source <source> --reference <reference> --treated-users <count> --treated-bad-users <count> --control-users <count> --control-bad-users <count> --evaluation-errors <pairs>`.";

const TEXT_NAMES = [
  "app",
  "flag",
  "reason",
  "digest",
  "verdict",
  "record-source",
  "reference",
  "evaluation-errors",
] as const;

const COUNT_NAMES = [
  "stage",
  "treated-users",
  "treated-bad-users",
  "control-users",
  "control-bad-users",
] as const;

const PAIR = /^(treated|control):(.+)$/;

interface EvaluationError {
  group: string;
  kind: string;
}

interface StageRecordBody {
  reason: string;
  stage: number;
  digest: string;
  verdict: string;
  source: string;
  reference: string;
  treated_users: number;
  treated_bad_users: number;
  control_users: number;
  control_bad_users: number;
  evaluation_errors: EvaluationError[];
}

type StageRecordCall =
  { route: FlagAppWrite; body: StageRecordBody } | { problem: string };

export async function runStageRecord(context: CommandContext): Promise<number> {
  const call = stageRecordCallOf((key) => optionOf(context, key));
  if ("problem" in call) {
    context.deps.stderr(`${call.problem}\n`);
    return FAILED;
  }
  return sendCall(context, call);
}

function stageRecordCallOf(
  read: (key: string) => string | undefined,
): StageRecordCall {
  const values: Record<string, string> = {};
  for (const name of [...TEXT_NAMES, ...COUNT_NAMES]) {
    const value = read(name);
    if (value === undefined) {
      return { problem: `Missing --${name}. ${STAGE_RECORD_USAGE}` };
    }
    values[name] = value;
  }
  for (const name of COUNT_NAMES) {
    if (!isWholeNumber(values[name] ?? "")) {
      return {
        problem: `--${name} must be a whole number, such as 7. ${STAGE_RECORD_USAGE}`,
      };
    }
  }
  const errors = evaluationErrorsOf(values["evaluation-errors"] ?? "");
  if ("problem" in errors) {
    return { problem: errors.problem };
  }
  return {
    route: {
      method: "POST",
      path: `${flagPath(values["app"] ?? "", values["flag"] ?? "")}/stage-records`,
    },
    body: {
      reason: values["reason"] ?? "",
      stage: Number(values["stage"]),
      digest: values["digest"] ?? "",
      verdict: values["verdict"] ?? "",
      source: values["record-source"] ?? "",
      reference: values["reference"] ?? "",
      treated_users: Number(values["treated-users"]),
      treated_bad_users: Number(values["treated-bad-users"]),
      control_users: Number(values["control-users"]),
      control_bad_users: Number(values["control-bad-users"]),
      evaluation_errors: errors.errors,
    },
  };
}

function evaluationErrorsOf(
  value: string,
): { errors: EvaluationError[] } | { problem: string } {
  if (value === "none") {
    return { errors: [] };
  }
  const errors: EvaluationError[] = [];
  for (const pair of value.split(",")) {
    const match = PAIR.exec(pair.trim());
    if (match === null) {
      return {
        problem: `--evaluation-errors has the pair "${pair.trim()}", which is not group:kind with the group treated or control, such as treated:parse_error. Write none when there is no error. ${STAGE_RECORD_USAGE}`,
      };
    }
    errors.push({ group: match[1] ?? "", kind: match[2] ?? "" });
  }
  return { errors };
}

function isWholeNumber(value: string): boolean {
  return /^\d+$/.test(value) && Number.isSafeInteger(Number(value));
}
