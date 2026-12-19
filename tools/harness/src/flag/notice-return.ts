export type SeriesResult = "failed" | "passed" | "absent";

export interface OpenNotice {
  flag: string;
  stage: number;
  record_id: number;
  opened_at: string;
}

export interface SeriesInput {
  flag: string;
  stage: number;
  result: SeriesResult;
}

export interface ReturnOptions {
  app: string;
  flag: string;
  reason: string;
  "base-revision": number;
  "to-stage": number;
  "stage-record-id": number;
}

export interface ReturnComment {
  url: string;
  body: string;
}

export interface ReturnGh {
  listComments(ticket: number): Promise<ReturnComment[]>;
  createComment(ticket: number, body: string): Promise<ReturnComment>;
}

export interface ReturnOnNoticeInput {
  app: string;
  revision: number;
  rolloutTicket: number;
  now: string;
  notice: OpenNotice | undefined;
  series: SeriesInput;
}

export type ReturnCallOutcome =
  | { status: "returned"; overdue: boolean }
  | { status: "return-failed"; exitCode: number; overdue: boolean };

export interface ReturnOnNoticeResult {
  returnCall: ReturnCallOutcome | undefined;
  wouldReturn: ReturnComment | undefined;
}

const RETURN_REASON = "open return notice";
const OVERDUE_MS = 60 * 60 * 1000;

interface ReturnPlan {
  options: ReturnOptions;
  overdue: boolean;
}

function planReturn(input: ReturnOnNoticeInput): ReturnPlan | undefined {
  const notice = input.notice;
  if (notice === undefined || notice.stage < 1) {
    return undefined;
  }
  const ageMs = Date.parse(input.now) - Date.parse(notice.opened_at);
  return {
    options: {
      app: input.app,
      flag: notice.flag,
      reason: RETURN_REASON,
      "base-revision": input.revision,
      "to-stage": notice.stage - 1,
      "stage-record-id": notice.record_id,
    },
    overdue: ageMs > OVERDUE_MS,
  };
}

async function callReturn(
  input: ReturnOnNoticeInput,
  runReturn: (options: ReturnOptions) => Promise<number>,
): Promise<ReturnCallOutcome | undefined> {
  const plan = planReturn(input);
  if (plan === undefined) {
    return undefined;
  }
  const exitCode = await runReturn(plan.options);
  if (exitCode === 0) {
    return { status: "returned", overdue: plan.overdue };
  }
  return { status: "return-failed", exitCode, overdue: plan.overdue };
}

function markerOf(app: string, series: SeriesInput): string {
  return `would-return: ${app} ${series.flag} ${series.stage}`;
}

function commentBody(app: string, series: SeriesInput): string {
  return [
    `would return: flag ${series.flag} stage ${series.stage}`,
    "",
    markerOf(app, series),
    "",
  ].join("\n");
}

async function writeWouldReturn(
  input: ReturnOnNoticeInput,
  gh: ReturnGh,
): Promise<ReturnComment | undefined> {
  if (input.series.result !== "failed") {
    return undefined;
  }
  const marker = markerOf(input.app, input.series);
  const comments = await gh.listComments(input.rolloutTicket);
  const marked = comments.some((comment) =>
    comment.body.split("\n").includes(marker),
  );
  if (marked) {
    return undefined;
  }
  return gh.createComment(
    input.rolloutTicket,
    commentBody(input.app, input.series),
  );
}

export async function returnOnNotice(
  input: ReturnOnNoticeInput,
  runReturn: (options: ReturnOptions) => Promise<number>,
  gh: ReturnGh,
): Promise<ReturnOnNoticeResult> {
  const returnCall = await callReturn(input, runReturn);
  const wouldReturn = await writeWouldReturn(input, gh);
  return { returnCall, wouldReturn };
}
