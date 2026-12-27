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
import { modelOf, sameModelFamily } from "./post-brief.js";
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

export const VERDICT_COMMAND = "decision post verdict";

const CHALLENGER = "challenger";

export interface VerdictOptions {
  readonly issue: number;
  readonly outsideProduct: boolean;
  readonly twoWayCheck: boolean;
  readonly capRound?: (issue: number, digest: string) => Promise<void>;
}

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
  if (sameModelFamily(author.model, writer.model)) {
    throw new DecisionError(
      `The verdict's model (${writer.model}) is in the same model family as the brief's model (${author.model}), so the verdict is refused: a challenger runs on a different model family from the researcher. Spawn the challenger on another model with \`harness session spawn --model\`, then rerun.`,
    );
  }
  if (author.session === writer.session) {
    throw new DecisionError(
      `This session wrote the brief (session ${author.session}), so it cannot give the brief's verdict. Post the verdict from a different challenger session, then rerun.`,
    );
  }
  const digest = briefDigest(briefBody);
  await options.capRound?.(issue, digest);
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

export const READING_COMMAND = "decision post reading";

export interface ReadingPorts {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly comment: (body: string) => Promise<string>;
  readonly marker: (writer: Writer) => string;
}

export interface PostedReading {
  readonly url: string;
}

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
