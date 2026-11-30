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
import { renderBrief, type Writer } from "./markers.js";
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

/** A model name the writer marker and the ledger can carry: the same rule the ledger checks. */
const MODEL = /^[a-z0-9][a-z0-9._-]{0,99}$/;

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
}

/** What a brief names beside its body: the earlier decision it supersedes, when it names one (#2777). */
export interface BriefOptions {
  /** The earlier decision's issue number, given by --supersedes. Absent when the brief supersedes none. */
  readonly supersedes?: number;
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
 * approval syntax, or the decision it supersedes is not a shape:decision issue. When the issue is filed
 * but its event is not recorded, the refusal gives its URL and says not to file it again. With a
 * supersedes, decision.superseded is recorded after decision.brief-posted (#2777).
 */
export async function postBrief(
  ports: BriefPorts,
  body: string,
  options: BriefOptions = {},
): Promise<PostedBrief> {
  const parsed = parseBrief(body);
  if ("missing" in parsed) {
    throw new DecisionError(incomplete(parsed.missing));
  }
  const { brief } = parsed;
  if (carriesApproval(body)) {
    throw new DecisionError(APPROVAL_REFUSAL);
  }
  const { sender, writer } = writerOf(ports.env);
  const { supersedes } = options;
  if (supersedes !== undefined) {
    await checkSuperseded(ports, supersedes, BRIEF_LABEL);
  }
  const text = withoutSender(body.replace(/\r\n/g, "\n")).trim();
  const title = titleOf(brief);
  const filed = await ports.file({
    title,
    body: renderBrief(sender, writer, text),
    label: BRIEF_LABEL,
  });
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
