// The Resume comment of plan 18's working ahead (#2231): one comment per issue, written by `plan resume write` and read by
// `plan resume read`. It carries the sender line first, the main commit it was checked against, and the resume state.
// Work prepared ahead opens no pull request, so this comment is the only record it leaves on GitHub.
// Docs: infra/plans/18-product-lanes.md (Coordination, Working ahead; Step 6).

import {
  NAME_VARIABLE,
  ROLE_VARIABLE,
  readSender,
  signedBody,
  withoutSender,
  type Sender,
} from "../sender/index.js";

/** The heading every Resume comment starts with, after its sender line. */
export const RESUME_HEADING = "## Resume";

/** The hidden marker that finds the one Resume comment on an issue; it sits on the line after the heading. */
export const RESUME_MARKER = "<!-- plan-resume:state -->";

/** The command word the sender line names, as every harness post names its command. */
export const RESUME_COMMAND = "plan resume write";

/** The line that carries the main commit the state was checked against. */
const MAIN_PREFIX = "Checked against main: ";
const MAIN_LINE = /^Checked against main: ([0-9a-f]{40})$/;

/** A refusal that names what is wrong and how to fix it; nothing is posted or changed when one is thrown. */
export class ResumeError extends Error {}

type Env = Readonly<Record<string, string | undefined>>;

/** A comment on the issue: its id and its body. */
export interface ResumeComment {
  readonly id: number;
  readonly body: string;
}

/** The Resume comment as read: its id, its sender when the sender line names one, the main commit checked and the state. */
export interface Resume {
  readonly id: number;
  readonly sender?: Sender;
  readonly checkedAgainst: string;
  readonly state: string;
}

/** The gh-backed ports on one issue: the spawn environment, the issue's comments, main's head, and the two writes. */
export interface ResumePorts {
  readonly env: Env;
  readonly comments: () => Promise<readonly ResumeComment[]>;
  readonly main: () => Promise<string>;
  readonly post: (body: string) => Promise<string>;
  readonly update: (id: number, body: string) => Promise<string>;
}

/** What a write did: whether it created the comment or updated the one there was, its URL and the main commit checked. */
export interface Written {
  readonly action: "created" | "updated";
  readonly url: string;
  readonly main: string;
}

/** What a read found: the stored Resume, main's head now, and whether main has moved on from the commit it was checked against. */
export interface ReadResume {
  readonly resume: Resume;
  readonly main: string;
  readonly recheck: boolean;
}

const NO_STATE =
  "No resume state on stdin, so there is nothing to write. Pipe the state into the command, then rerun.";

const SHA = /^[0-9a-f]{40}$/;

/** The body a Resume comment is written as, without its sender line, which the post adds first. */
export function resumeBodyOf(main: string, state: string): string {
  return [
    RESUME_HEADING,
    RESUME_MARKER,
    `${MAIN_PREFIX}${main}`,
    "",
    state,
  ].join("\n");
}

/** Why the spawn environment cannot name the session the sender line needs, with the fix; undefined when it can. */
export function spawnEnvError(env: Env): string | undefined {
  if ((env[ROLE_VARIABLE] ?? "") !== "" && (env[NAME_VARIABLE] ?? "") !== "") {
    return undefined;
  }
  return `${ROLE_VARIABLE} and ${NAME_VARIABLE} are not both set, so the Resume comment's sender line cannot name the session. Run plan resume write from a session that \`harness session spawn\` started, which sets both, then rerun.`;
}

/** Whether a comment is a Resume comment: its heading and its marker, after any sender line. */
function isResumeComment(body: string): boolean {
  const [heading, marker] = withoutSender(body).split("\n");
  return heading === RESUME_HEADING && marker === RESUME_MARKER;
}

/** The one Resume comment among the issue's comments, or undefined when there is none. Refused when there are two. */
export function resumeCommentOf(
  comments: readonly ResumeComment[],
): ResumeComment | undefined {
  const found = comments.filter((comment) => isResumeComment(comment.body));
  if (found.length > 1) {
    const ids = found
      .map((comment) => `#issuecomment-${comment.id}`)
      .join(", ");
    throw new ResumeError(
      `${found.length} Resume comments are on the issue (${ids}), so the state cannot be told apart. Delete all but one, then rerun.`,
    );
  }
  return found[0];
}

/** A stored Resume comment, read: its sender, the main commit it was checked against and its state. */
export function parseResume(comment: ResumeComment): Resume {
  const sender = readSender(comment.body);
  const lines = withoutSender(comment.body).split("\n");
  const main = MAIN_LINE.exec(lines[2] ?? "")?.[1];
  if (main === undefined) {
    throw new ResumeError(
      `The Resume comment ${comment.id} cannot be read: its "Checked against main:" line is missing. Rewrite it with \`harness plan resume write --issue <n>\`, which replaces it in place.`,
    );
  }
  return {
    id: comment.id,
    ...(sender === undefined ? {} : { sender }),
    checkedAgainst: main,
    state: lines.slice(4).join("\n"),
  };
}

/** Whether main has moved on from the commit the state was checked against. */
export function recheckNeeded(checkedAgainst: string, main: string): boolean {
  return checkedAgainst !== main;
}

/** main's head commit, trimmed; refused when the output is not a commit SHA, so nothing is checked against it. */
export function mainShaOf(text: string): string {
  const sha = text.trim();
  if (!SHA.test(sha)) {
    throw new ResumeError(
      `main's head commit cannot be read: GitHub printed "${sha.slice(0, 80)}", not a commit SHA. Check \`gh auth status\`, then rerun the same command.`,
    );
  }
  return sha;
}

/**
 * Writes the Resume comment: created when the issue has none, otherwise the one there is updated in place. The spawn
 * environment and the state are checked before anything is read from GitHub, so a refusal calls no port.
 */
export async function writeResume(
  ports: ResumePorts,
  state: string,
): Promise<Written> {
  const missing = spawnEnvError(ports.env);
  if (missing !== undefined) {
    throw new ResumeError(missing);
  }
  const text = state.trim();
  if (text === "") {
    throw new ResumeError(NO_STATE);
  }
  const existing = resumeCommentOf(await ports.comments());
  const main = mainShaOf(await ports.main());
  const signed = signedBody(
    ports.env,
    RESUME_COMMAND,
    resumeBodyOf(main, text),
  );
  if ("error" in signed) {
    throw new ResumeError(signed.error);
  }
  if (existing === undefined) {
    return { action: "created", url: await ports.post(signed.body), main };
  }
  return {
    action: "updated",
    url: await ports.update(existing.id, signed.body),
    main,
  };
}

/** Reads the Resume comment, or undefined when the issue has none. Reads only; it posts and updates nothing. */
export async function readResume(
  ports: ResumePorts,
): Promise<ReadResume | undefined> {
  const existing = resumeCommentOf(await ports.comments());
  if (existing === undefined) {
    return undefined;
  }
  const resume = parseResume(existing);
  const main = mainShaOf(await ports.main());
  return { resume, main, recheck: recheckNeeded(resume.checkedAgainst, main) };
}
