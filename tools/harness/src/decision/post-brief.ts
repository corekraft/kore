import {
  APPROVAL_REFUSAL,
  MODEL_VARIABLE,
  ROLE_VARIABLE,
  carriesApproval,
  senderFrom,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import {
  BRIEF_FIELDS,
  parseBrief,
  type BriefCategory,
  type DecisionBrief,
  type MissingField,
} from "./brief.js";
import { DecisionError } from "./decision.js";
import {
  briefDigest,
  briefTextOf,
  renderBrief,
  type Writer,
} from "./markers.js";
import {
  checkSuperseded,
  recordSupersession,
  type SupersessionPorts,
} from "./post-supersession.js";

/**
 * `decision post brief` (ADR 0191, #2251): files a decision brief as a shape:decision issue. The
 * sender line and the model are read from the spawn environment, never from the body. The body is
 * checked by the brief parser first, so an incomplete brief files nothing. Moved out of post.ts so
 * that file stays within its line budget (#2777); the verdict and the reading stay in post.ts.
 */

/** The label a brief's issue carries (ADR 0192). */
export const BRIEF_LABEL = "shape:decision";

/** The command a brief's sender line names. */
export const POST_COMMAND = "decision post brief";

/** The only role that writes a decision brief once decision-research-first is on (#2471). */
const RESEARCHER = "researcher";

/** A model name the writer marker and the ledger can carry: the same rule the ledger checks. */
const MODEL = /^[a-z0-9][a-z0-9._-]{0,99}$/;

/** A brief issue as GitHub holds it: its number, URL, title and body. */
export interface FiledBrief {
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly body: string;
}

export interface BriefPorts extends SupersessionPorts {
  /** The spawn environment the sender line and the model are read from. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Files the issue with its title, body and label, and returns its number and URL. */
  readonly file: (issue: {
    title: string;
    body: string;
    label: string;
  }) => Promise<{ number: number; url: string }>;
  /** Records decision.brief-posted for the filed issue: its category, and the writer's role, session and model. */
  readonly record: (event: {
    number: number;
    label: string;
    role: string;
    session: string;
    writerModel: string;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
  /**
   * The shape:decision issues GitHub holds whose title contains this one, in any state, with their bodies. A rerun
   * of a brief with --supersedes finds the same brief among them; an error names the fix (#2777).
   */
  readonly filedWithTitle: (
    title: string,
  ) => Promise<{ issues: readonly FiledBrief[] } | { error: string }>;
  /** Whether the ledger holds decision.brief-posted for this issue, so a rerun records it only when a run left it out. */
  readonly briefRecorded: (number: number) => Promise<boolean>;
}

/**
 * What a brief names beside its body: the earlier decision it supersedes, when it names one (#2777), and whether
 * decision-research-first is on (#2471). On, the reversibility section must carry its five lines; off, which is
 * the default and main's, the brief is parsed without them.
 */
export interface BriefOptions {
  /** The earlier decision's issue number, given by --supersedes. Absent when the brief supersedes none. */
  readonly supersedes?: number;
  /** Whether decision-research-first is on. Absent or false parses the brief as main does. */
  readonly researchFirst?: boolean;
}

export interface PostedBrief {
  readonly number: number;
  readonly url: string;
  readonly category: BriefCategory;
  readonly title: string;
}

/** Each missing field, named by its heading and what is wrong with it, one per line. */
function incomplete(missing: readonly MissingField[]): string {
  const lines = missing.map(({ field, reason }) => {
    const heading =
      BRIEF_FIELDS.find((entry) => entry.key === field)?.heading ?? field;
    return `- ${heading}: ${reason}`;
  });
  return `The brief is incomplete, so nothing is filed. Fix each field, then rerun:\n${lines.join("\n")}`;
}

/**
 * The sender and the writer marker's fields, read from the environment. Refused, with the fix, when
 * the session cannot be named or its model is missing or not a model name its kind (brief, verdict or reading) can carry.
 */
export function modelOf(env: BriefPorts["env"], what: string): string {
  const model = env[MODEL_VARIABLE] ?? "";
  if (model === "") {
    throw new DecisionError(
      `${MODEL_VARIABLE} is not set, so the ${what} cannot name the model that wrote it. Spawn the session with \`harness session spawn\`, which records its model, then rerun.`,
    );
  }
  if (!MODEL.test(model)) {
    throw new DecisionError(
      `${MODEL_VARIABLE} "${model}" is not a model name a ${what} can carry: use lowercase letters, digits, ".", "_" and "-", starting with a letter or digit, such as claude-haiku-5-5.`,
    );
  }
  return model;
}

function writerOf(env: BriefPorts["env"]): { sender: Sender; writer: Writer } {
  const sender = senderFrom(env, POST_COMMAND);
  if ("error" in sender) {
    throw new DecisionError(sender.error);
  }
  if (sender.session === undefined) {
    throw new DecisionError(
      `${ROLE_VARIABLE} is not set, so the brief cannot name the session that wrote it. Post it from a session spawned with \`harness session spawn\`, which sets its role, name and model, then rerun.`,
    );
  }
  const model = modelOf(env, "brief");
  return {
    sender,
    writer: {
      role: sender.session.role,
      session: sender.session.name,
      model,
    },
  };
}

/** The issue title: "Decision: " and the question on one line. */
function titleOf(brief: DecisionBrief): string {
  return `Decision: ${brief.question.replace(/\s+/g, " ").trim()}`;
}

/**
 * Files one brief. Refused with nothing filed or recorded when the body is an incomplete brief, the
 * session cannot be named, its model is missing or not a model name, the body carries guardrail
 * approval syntax, or the decision it supersedes is not a shape:decision issue. With decision-research-first on,
 * a session whose role is not researcher is refused too. When the issue is filed
 * but its event is not recorded, the refusal gives its URL and says not to file it again. With a
 * supersedes, decision.superseded is recorded after decision.brief-posted, and a rerun of the same brief
 * finds it already filed and records only the events that are missing (#2777).
 */
export async function postBrief(
  ports: BriefPorts,
  body: string,
  options: BriefOptions = {},
): Promise<PostedBrief> {
  const parsed = parseBrief(body, {
    researchFirst: options.researchFirst === true,
  });
  if ("missing" in parsed) {
    throw new DecisionError(incomplete(parsed.missing));
  }
  const { brief } = parsed;
  if (carriesApproval(body)) {
    throw new DecisionError(APPROVAL_REFUSAL);
  }
  const { sender, writer } = writerOf(ports.env);
  if (options.researchFirst === true && writer.role !== RESEARCHER) {
    throw new DecisionError(
      `Only a researcher session posts a brief, and this session's role is ${writer.role}. Post the brief from a researcher spawned with \`harness session spawn\`, then rerun.`,
    );
  }
  const { supersedes } = options;
  if (supersedes !== undefined) {
    await checkSuperseded(ports, supersedes, BRIEF_LABEL);
  }
  const text = withoutSender(body.replace(/\r\n/g, "\n")).trim();
  const title = titleOf(brief);
  const rendered = renderBrief(sender, writer, text);
  // A rerun that names a supersedes may find its brief already filed: it then files nothing, and records only
  // the events a failed run left out (#2777).
  const resumed =
    supersedes === undefined
      ? undefined
      : await filedAlready(ports, title, text);
  const filed =
    resumed ??
    (await ports.file({ title, body: rendered, label: BRIEF_LABEL }));
  if (resumed === undefined || !(await ports.briefRecorded(filed.number))) {
    await recordBrief(ports, filed, brief, writer);
  }
  if (supersedes !== undefined) {
    await recordSupersession(ports, filed, supersedes);
  }
  return {
    number: filed.number,
    url: filed.url,
    category: brief.category,
    title,
  };
}

/**
 * The brief already filed under this title with this text, when GitHub holds one. The text is matched by its digest,
 * without the sender line and the writer marker, so the same brief from another session is found and a changed brief
 * is a new brief, filed as usual. Refused, with the fix, when GitHub cannot list them.
 */
async function filedAlready(
  ports: BriefPorts,
  title: string,
  text: string,
): Promise<{ number: number; url: string } | undefined> {
  const listed = await ports.filedWithTitle(title);
  if ("error" in listed) {
    throw new DecisionError(listed.error);
  }
  const digest = briefDigest(text);
  const match = listed.issues.find(
    (issue) =>
      issue.title === title && briefDigest(briefTextOf(issue.body)) === digest,
  );
  return match === undefined
    ? undefined
    : { number: match.number, url: match.url };
}

/** Records decision.brief-posted for a filed brief; refused with its URL when the ledger refuses it. */
async function recordBrief(
  ports: BriefPorts,
  filed: { number: number; url: string },
  brief: DecisionBrief,
  writer: Writer,
): Promise<void> {
  const recorded = await ports.record({
    number: filed.number,
    label: brief.category,
    role: writer.role,
    session: writer.session,
    writerModel: writer.model,
  });
  if (!recorded.ok) {
    throw new DecisionError(
      `The brief was filed at ${filed.url}, but its event was not recorded: ${recorded.message} Do not file it again.`,
    );
  }
}
