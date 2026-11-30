import {
  APPROVAL_REFUSAL,
  formatSender,
  ROLE_VARIABLE,
  carriesApproval,
  senderFrom,
  withoutSender,
  type Sender,
} from "../sender/index.js";
import { DecisionError } from "./decision.js";
import { modelOf } from "./post-brief.js";
import {
  briefDigest,
  parseWriterMarker,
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
 * The verdict and the reading on a decision (ADR 0191, #2254, #2259). A brief is filed by
 * post-brief.ts; both share modelOf, which reads the model the session was spawned with.
 */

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
