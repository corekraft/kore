import type { VerdictDoor } from "./verdict-input.js";

export interface IssueComment {
  readonly body: string;
  readonly url: string;
}

export type VerdictEventKind = "decision.verdict" | "decision.route-checked";

export type RecordedPort = (
  kind: VerdictEventKind,
  issue: number,
  session: string,
  digest: string,
) => Promise<boolean>;

export function resumeCommand(issue: number): string {
  return `\`harness decision post verdict --issue ${issue}\``;
}

export interface VerdictPorts {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly brief: (issue: number) => Promise<string>;
  readonly comments: (issue: number) => Promise<readonly IssueComment[]>;
  readonly comment: (issue: number, body: string) => Promise<string>;
  readonly recorded: RecordedPort;
  readonly record: (event: {
    number: number;
    door: VerdictDoor;
    escalates: boolean;
    outsideProduct: boolean;
    role: string;
    session: string;
    writerModel: string;
    digest?: string;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
}

export type VerdictRecord = Parameters<VerdictPorts["record"]>[0];

export interface PostedVerdict {
  readonly number: number;
  readonly url: string;
  readonly door: VerdictDoor;
  readonly escalates: boolean;
  readonly outsideProduct: boolean;
  readonly reused: boolean;
  readonly session: string;
  readonly digest: string;
}

export function postedVerdictOf(
  event: VerdictRecord,
  digest: string,
  url: string,
  reused: boolean,
): PostedVerdict {
  return {
    number: event.number,
    url,
    door: event.door,
    escalates: event.escalates,
    outsideProduct: event.outsideProduct,
    reused,
    session: event.session,
    digest,
  };
}
