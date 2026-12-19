import { flagPath, type FlagAppWrite } from "./flag-app-client.js";

const ADVANCE_USAGE =
  "Run `harness flag app advance --app <app> --flag <flag> --reason <reason> --base-revision <revision> [--to-stage <stage>]`.";
const RETURN_USAGE =
  "Run `harness flag app return --app <app> --flag <flag> --reason <reason> --base-revision <revision> --to-stage <stage> [--stage-record-id <id>]`.";

export interface AdvanceBody {
  reason: string;
  base_revision: number;
  to_stage?: number;
}

export interface ReturnBody {
  reason: string;
  base_revision: number;
  to_stage: number;
  stage_record_id?: number;
}

export type AdvanceCall =
  { route: FlagAppWrite; body: AdvanceBody } | { problem: string };

export type ReturnCall =
  { route: FlagAppWrite; body: ReturnBody } | { problem: string };

type Reader = (key: string) => string | undefined;

type Parsed<T> = { value: T } | { problem: string };

interface Common {
  path: string;
  reason: string;
  revision: number;
}

export function advanceCallOf(read: Reader): AdvanceCall {
  const common = commonOf(read, ADVANCE_USAGE);
  if ("problem" in common) {
    return common;
  }
  const body: AdvanceBody = {
    reason: common.reason,
    base_revision: common.revision,
  };
  if (read("to-stage") !== undefined) {
    const stage = numberOf(read, "to-stage", ADVANCE_USAGE);
    if ("problem" in stage) {
      return stage;
    }
    body.to_stage = stage.value;
  }
  return { route: { method: "POST", path: `${common.path}/advance` }, body };
}

export function returnCallOf(read: Reader): ReturnCall {
  const common = commonOf(read, RETURN_USAGE);
  if ("problem" in common) {
    return common;
  }
  const stage = numberOf(read, "to-stage", RETURN_USAGE);
  if ("problem" in stage) {
    return stage;
  }
  const body: ReturnBody = {
    reason: common.reason,
    base_revision: common.revision,
    to_stage: stage.value,
  };
  if (read("stage-record-id") !== undefined) {
    const record = numberOf(read, "stage-record-id", RETURN_USAGE);
    if ("problem" in record) {
      return record;
    }
    body.stage_record_id = record.value;
  }
  return { route: { method: "POST", path: `${common.path}/return` }, body };
}

function commonOf(read: Reader, usage: string): Common | { problem: string } {
  const app = textOf(read, "app", usage);
  if ("problem" in app) {
    return app;
  }
  const flag = textOf(read, "flag", usage);
  if ("problem" in flag) {
    return flag;
  }
  const reason = textOf(read, "reason", usage);
  if ("problem" in reason) {
    return reason;
  }
  const revision = numberOf(read, "base-revision", usage);
  if ("problem" in revision) {
    return revision;
  }
  return {
    path: flagPath(app.value, flag.value),
    reason: reason.value,
    revision: revision.value,
  };
}

function textOf(read: Reader, name: string, usage: string): Parsed<string> {
  const value = read(name);
  return value === undefined
    ? { problem: `Missing --${name}. ${usage}` }
    : { value };
}

function numberOf(read: Reader, name: string, usage: string): Parsed<number> {
  const text = textOf(read, name, usage);
  if ("problem" in text) {
    return text;
  }
  return /^\d+$/.test(text.value)
    ? { value: Number(text.value) }
    : {
        problem: `--${name} must be a whole number, such as 7. ${usage}`,
      };
}
