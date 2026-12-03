import type { LedgerEvent } from "../ledger/index.js";
import { time } from "./github-waits.js";

const HEAD_LENGTH = 7;

const VERDICT = /^(?:posted|unchanged):([0-9a-f]{7,40})$/;
const SEND_BACK_HEAD = /@([0-9a-f]{7,40})$/;

export interface Verdict {
  number: number;
  head: string;
  at: number;
  findings: number | undefined;
  rules: string[];
}

export interface HeadNaming {
  number: number;
  head: string;
  at: number;
}

export function verdictsOf(events: LedgerEvent[]): Verdict[] {
  return events.flatMap((e) => {
    const head = VERDICT.exec(e.label ?? "")?.[1];
    if (
      e.kind !== "review.run" ||
      e.number === undefined ||
      head === undefined
    ) {
      return [];
    }
    return [
      {
        number: e.number,
        head: head.slice(0, HEAD_LENGTH),
        at: time(e),
        findings: e.findings,
        rules: e.rules === undefined ? [] : e.rules.split(","),
      },
    ];
  });
}

export function sendBackHeadOf(event: LedgerEvent): string | undefined {
  return SEND_BACK_HEAD.exec(event.label ?? "")?.[1]?.slice(0, HEAD_LENGTH);
}

export function headNamings(events: LedgerEvent[]): HeadNaming[] {
  const verdicts = verdictsOf(events).map(({ number, head, at }) => ({
    number,
    head,
    at,
  }));
  const sendBacks = events.flatMap((e) => {
    const head = sendBackHeadOf(e);
    return e.kind === "send-back" &&
      e.number !== undefined &&
      head !== undefined
      ? [{ number: e.number, head, at: time(e) }]
      : [];
  });
  return [...verdicts, ...sendBacks];
}

export function isReviewedAtHead(
  number: number,
  mergedAt: number,
  verdicts: Verdict[],
  namings: HeadNaming[],
): boolean {
  const before = namings
    .filter((n) => n.number === number && n.at <= mergedAt)
    .sort((a, b) => a.at - b.at);
  const head = before.at(-1)?.head;
  return (
    head !== undefined &&
    verdicts.some(
      (v) => v.number === number && v.head === head && v.at <= mergedAt,
    )
  );
}
