import type { VerdictDoor } from "./verdict-input.js";

// The ports a posted verdict and its route reach GitHub and the ledger through (#2254). They are typed here,
// apart from postVerdict, so the rerun and the route record can share them without importing each other.

/** A comment on the brief issue: its body as GitHub holds it, and its URL. */
export interface IssueComment {
  readonly body: string;
  readonly url: string;
}

/** The ledger kinds a verdict's events are found under: the verdict itself and its route check. */
export type VerdictEventKind = "decision.verdict" | "decision.route-checked";

/**
 * Whether the ledger holds an event of the kind for this issue, challenger session and brief digest. A
 * rerun checks it, so it records only the event a failed run left out.
 */
export type RecordedPort = (
  kind: VerdictEventKind,
  issue: number,
  session: string,
  digest: string,
) => Promise<boolean>;

/** The command that resumes a verdict whose post or record failed: the same verdict, given again on stdin. */
export function resumeCommand(issue: number): string {
  return `\`harness decision post verdict --issue ${issue}\``;
}

export interface VerdictPorts {
  /** The spawn environment the sender line and the model are read from. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Reads the brief issue's body as GitHub holds it. */
  readonly brief: (issue: number) => Promise<string>;
  /** Reads the comments on the brief issue, which hold the verdicts already posted. */
  readonly comments: (issue: number) => Promise<readonly IssueComment[]>;
  /** Posts the verdict as a comment on the brief issue and returns its URL. */
  readonly comment: (issue: number, body: string) => Promise<string>;
  /** Whether the ledger already holds the event of this kind for this issue, session and digest. */
  readonly recorded: RecordedPort;
  /**
   * Records decision.verdict: the door, the escalation and outside-product flags, and the challenger's role,
   * session and model. The brief digest is named only with decision-two-way-check on, which is what a rerun finds it by.
   */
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

/** The decision.verdict event a posted verdict records. */
export type VerdictRecord = Parameters<VerdictPorts["record"]>[0];

/** The verdict postVerdict returns: where it is on the issue, and whether this run posted it or found it there. */
export interface PostedVerdict {
  readonly number: number;
  readonly url: string;
  readonly door: VerdictDoor;
  readonly escalates: boolean;
  readonly outsideProduct: boolean;
  /** True when the same verdict was already on the issue, so this run posted nothing. */
  readonly reused: boolean;
  /** The challenger's session and the brief digest the verdict was given on: a rerun finds the verdict by them. */
  readonly session: string;
  readonly digest: string;
}

/** The verdict a post returns, from the event it recorded, the brief digest it was given on, and the comment's URL. */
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
