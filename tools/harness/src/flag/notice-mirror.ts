import type { FlagStage } from "./manifest.js";

export interface ReturnNotice {
  flag: string;
  stage: FlagStage;
  record_id: number;
  opened_at: string;
}

export interface RolloutComment {
  url: string;
  body: string;
}

export interface RolloutGh {
  listComments(ticket: number): Promise<RolloutComment[]>;
  createComment(ticket: number, body: string): Promise<RolloutComment>;
}

function markerOf(notice: ReturnNotice): string {
  return `return-notice: ${notice.flag} ${notice.stage} ${notice.record_id}`;
}

function commentBody(notice: ReturnNotice): string {
  return [
    "For the flag owner role.",
    "",
    `Flag \`${notice.flag}\` has an open return notice at stage \`${notice.stage}\`, from stage record \`${notice.record_id}\`.`,
    "",
    markerOf(notice),
    "",
  ].join("\n");
}

export async function mirrorReturnNotice(
  notice: ReturnNotice,
  rolloutTicket: number,
  gh: RolloutGh,
): Promise<RolloutComment | undefined> {
  const marker = markerOf(notice);
  const comments = await gh.listComments(rolloutTicket);
  const marked = comments.some((comment) =>
    comment.body.split("\n").includes(marker),
  );
  if (marked) {
    return undefined;
  }
  return gh.createComment(rolloutTicket, commentBody(notice));
}
