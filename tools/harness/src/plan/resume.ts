import {
  NAME_VARIABLE,
  ROLE_VARIABLE,
  readSender,
  signedBody,
  withoutSender,
  type Sender,
} from "../sender/index.js";

export const RESUME_HEADING = "## Resume";

export const RESUME_MARKER = "<!-- plan-resume:state -->";

export const RESUME_COMMAND = "plan resume write";

const MAIN_PREFIX = "Checked against main: ";
const MAIN_LINE = /^Checked against main: ([0-9a-f]{40})$/;

export class ResumeError extends Error {}

type Env = Readonly<Record<string, string | undefined>>;

export interface ResumeComment {
  readonly id: number;
  readonly body: string;
}

export interface Resume {
  readonly id: number;
  readonly sender?: Sender;
  readonly checkedAgainst: string;
  readonly state: string;
}

export interface ResumePorts {
  readonly env: Env;
  readonly comments: () => Promise<readonly ResumeComment[]>;
  readonly main: () => Promise<string>;
  readonly post: (body: string) => Promise<string>;
  readonly update: (id: number, body: string) => Promise<string>;
}

export interface Written {
  readonly action: "created" | "updated";
  readonly url: string;
  readonly main: string;
}

export interface ReadResume {
  readonly resume: Resume;
  readonly main: string;
  readonly recheck: boolean;
}

const NO_STATE =
  "No resume state on stdin, so there is nothing to write. Pipe the state into the command, then rerun.";

const SHA = /^[0-9a-f]{40}$/;

export function resumeBodyOf(main: string, state: string): string {
  return [
    RESUME_HEADING,
    RESUME_MARKER,
    `${MAIN_PREFIX}${main}`,
    "",
    state,
  ].join("\n");
}

export function spawnEnvError(env: Env): string | undefined {
  if ((env[ROLE_VARIABLE] ?? "") !== "" && (env[NAME_VARIABLE] ?? "") !== "") {
    return undefined;
  }
  return `${ROLE_VARIABLE} and ${NAME_VARIABLE} are not both set, so the Resume comment's sender line cannot name the session. Run plan resume write from a session that \`harness session spawn\` started, which sets both, then rerun.`;
}

function isResumeComment(body: string): boolean {
  const [heading, marker] = withoutSender(body).split("\n");
  return heading === RESUME_HEADING && marker === RESUME_MARKER;
}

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

export function recheckNeeded(checkedAgainst: string, main: string): boolean {
  return checkedAgainst !== main;
}

export function mainShaOf(text: string): string {
  const sha = text.trim();
  if (!SHA.test(sha)) {
    throw new ResumeError(
      `main's head commit cannot be read: GitHub printed "${sha.slice(0, 80)}", not a commit SHA. Check \`gh auth status\`, then rerun the same command.`,
    );
  }
  return sha;
}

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
