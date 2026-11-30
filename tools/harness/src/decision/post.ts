import {
  APPROVAL_REFUSAL,
  formatSender,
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
  parseWriterMarker,
  renderBrief,
  type Verdict,
  type Writer,
} from "./markers.js";
import type {
  PostedVerdict,
  VerdictPorts,
  VerdictRecord,
} from "./verdict-ports.js";
import { postOnce } from "./verdict-once.js";
import { postOrResume } from "./verdict-rerun.js";
import { parseVerdictInput } from "./verdict-input.js";

/**
 * `decision post brief` (ADR 0191, #2251): files a decision brief as a shape:decision issue. The
 * sender line and the model are read from the spawn environment, never from the body. The body is
 * checked by the brief parser first, so an incomplete brief files nothing.
 */

/** The label a brief's issue carries (ADR 0192). */
export const BRIEF_LABEL = "shape:decision";

/** The command a brief's sender line names. */
export const POST_COMMAND = "decision post brief";

/** The only role that writes a decision brief once decision-research-first is on (#2471). */
const RESEARCHER = "researcher";

/** A model name the writer marker and the ledger can carry: the same rule the ledger checks. */
const MODEL = /^[a-z0-9][a-z0-9._-]{0,99}$/;

export interface BriefPorts {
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
function modelOf(env: BriefPorts["env"], what: string): string {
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

export interface BriefPostOptions {
  /**
   * Whether decision-research-first is on (#2471). On, the brief's reversibility section must carry its five
   * lines; off, which is the default and main's, the brief is parsed without them.
   */
  readonly researchFirst?: boolean;
}

/**
 * Files one brief. Refused with nothing filed or recorded when the body is an incomplete brief, the
 * session cannot be named, its model is missing or not a model name, the body carries guardrail
 * approval syntax, or, with decision-research-first on, the session's role is not researcher. When the issue is filed but its event is not recorded, the refusal gives its URL
 * and says not to file it again.
 */
export async function postBrief(
  ports: BriefPorts,
  body: string,
  options: BriefPostOptions = {},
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
  return {
    number: filed.number,
    url: filed.url,
    category: brief.category,
    title,
  };
}

/** The command a verdict's sender line names. */
export const VERDICT_COMMAND = "decision post verdict";

/** Only a challenger tests a brief, so only a challenger session posts its verdict (ADR 0191). */
const CHALLENGER = "challenger";

export interface VerdictOptions {
  /** The brief issue's number. */
  readonly issue: number;
  /** Whether the challenger was outside the product (`--outside-product`). */
  readonly outsideProduct: boolean;
  /**
   * Whether decision-two-way-check is on. On, the post is resumable and names the brief digest it was given on;
   * off, the verdict is posted and recorded as main posts it, with no read of the issue's comments and no resume.
   */
  readonly twoWayCheck: boolean;
}

/**
 * The challenger's sender and writer, read from the spawn environment. Refused when the session cannot
 * be named, is not a challenger, or its model is missing or not a model name.
 */
function challengerOf(env: VerdictPorts["env"]): {
  sender: Sender;
  writer: Writer;
} {
  const sender = senderFrom(env, VERDICT_COMMAND);
  if ("error" in sender) {
    throw new DecisionError(sender.error);
  }
  if (sender.session === undefined) {
    throw new DecisionError(
      `${ROLE_VARIABLE} is not set, so the verdict cannot name the session that gave it. Post it from a session spawned with \`harness session spawn\`, which sets its role, name and model, then rerun.`,
    );
  }
  if (sender.session.role !== CHALLENGER) {
    throw new DecisionError(
      `Only a challenger session posts a verdict, and this session's role is ${sender.session.role}. Post the verdict from a challenger spawned with \`harness session spawn\`, then rerun.`,
    );
  }
  return {
    sender,
    writer: {
      role: sender.session.role,
      session: sender.session.name,
      model: modelOf(env, "verdict"),
    },
  };
}

/**
 * Posts one challenger's verdict on a brief: the verdict is parsed from stdin first, then the brief is
 * read for its writer marker. Refused with nothing posted or recorded when the verdict is not one, the
 * brief carries no writer marker, the verdict's model equals the brief's, the verdict comes from the
 * brief author's session, the sender is not a challenger, or the body carries guardrail approval syntax.
 * With decision-two-way-check on, when the comment is posted but its event is not recorded, the refusal gives its URL
 * and the command that resumes it; posting the same verdict again finds it on the issue and records only the missing
 * event, so nothing is posted twice. With it off, the post is main's: one comment, one record, and no resume.
 */
export async function postVerdict(
  ports: VerdictPorts,
  text: string,
  options: VerdictOptions,
): Promise<PostedVerdict> {
  const parsed = parseVerdictInput(text);
  if ("error" in parsed) {
    throw new DecisionError(parsed.error);
  }
  if (carriesApproval(text)) {
    throw new DecisionError(APPROVAL_REFUSAL);
  }
  const { input } = parsed;
  const { issue, outsideProduct, twoWayCheck } = options;
  const { sender, writer } = challengerOf(ports.env);
  const briefBody = await ports.brief(issue);
  const author = parseWriterMarker(briefBody);
  if (author === undefined) {
    throw new DecisionError(
      `Brief #${issue} carries no writer marker naming its model, so no verdict can be checked against the model that wrote it. Only a brief filed with \`harness decision post brief\` carries one, so this brief cannot be tested.`,
    );
  }
  if (author.model === writer.model) {
    throw new DecisionError(
      `The verdict's model equals the brief's model (${writer.model}), so the verdict is refused: a challenger runs on a different model from the researcher. Spawn the challenger on another model with \`harness session spawn --model\`, then rerun.`,
    );
  }
  if (author.session === writer.session) {
    throw new DecisionError(
      `This session wrote the brief (session ${author.session}), so it cannot give the brief's verdict. Post the verdict from a different challenger session, then rerun.`,
    );
  }
  const digest = briefDigest(briefBody);
  const fields = {
    brief: issue,
    counterArgument: input.counterArgument,
    escalates: input.escalates,
    outsideProduct,
    digest,
  };
  const verdict: Verdict =
    input.door === "two-way" && input.tests !== undefined
      ? { ...fields, door: "two-way", tests: input.tests }
      : { ...fields, door: "one-way" };
  const event: VerdictRecord = {
    number: issue,
    door: input.door,
    escalates: input.escalates,
    outsideProduct,
    role: writer.role,
    session: writer.session,
    writerModel: writer.model,
  };
  if (!twoWayCheck) {
    return postOnce(ports, { sender, writer, verdict, event });
  }
  return postOrResume(ports, {
    sender,
    writer,
    verdict,
    event: { ...event, digest },
  });
}

/** The command a reading's sender line names (#2259). */
export const READING_COMMAND = "decision post reading";

export interface ReadingPorts {
  /** The spawn environment the sender line and the model are read from. */
  readonly env: Readonly<Record<string, string | undefined>>;
  /** Posts the reading as one comment on the decision's issue, and returns its URL. */
  readonly comment: (body: string) => Promise<string>;
  /** The marker that names the writing session and its model, rendered as a brief's writer marker is. */
  readonly marker: (writer: Writer) => string;
}

export interface PostedReading {
  readonly url: string;
}

/**
 * Posts one reading on a decision's issue: the reading is read from stdin, and its sender line and model marker
 * come from the spawn environment, never the text. Refused with nothing posted when the reading is empty, the body
 * carries guardrail approval syntax, or the session cannot be named or its model is missing or not a model name.
 */
export async function postReading(
  ports: ReadingPorts,
  body: string,
): Promise<PostedReading> {
  const text = withoutSender(body.replace(/\r\n/g, "\n")).trim();
  if (text === "") {
    throw new DecisionError(
      "The reading is empty, so nothing is posted. Write the reading on stdin, then rerun.",
    );
  }
  if (carriesApproval(body)) {
    throw new DecisionError(APPROVAL_REFUSAL);
  }
  const { sender, writer } = readingWriterOf(ports.env);
  const url = await ports.comment(
    `${formatSender(sender)}\n${ports.marker(writer)}\n${text}`,
  );
  return { url };
}

/**
 * The reading's sender and writer, read from the spawn environment. Refused when the session cannot be named
 * or its model is missing or not a model name.
 */
function readingWriterOf(env: ReadingPorts["env"]): {
  sender: Sender;
  writer: Writer;
} {
  const sender = senderFrom(env, READING_COMMAND);
  if ("error" in sender) {
    throw new DecisionError(sender.error);
  }
  if (sender.session === undefined) {
    throw new DecisionError(
      `${ROLE_VARIABLE} is not set, so the reading cannot name the session that wrote it. Post it from a session spawned with \`harness session spawn\`, which sets its role, name and model, then rerun.`,
    );
  }
  return {
    sender,
    writer: {
      role: sender.session.role,
      session: sender.session.name,
      model: modelOf(env, "reading"),
    },
  };
}
