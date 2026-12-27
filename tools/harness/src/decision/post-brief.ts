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
import { modelFamilyOf } from "../runtime/index.js";
import { DecisionError } from "./decision.js";
import {
  closeSuperseded,
  refuseDuplicate,
  type DedupePorts,
} from "./post-dedupe.js";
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

export const BRIEF_LABEL = "shape:decision";

export const POST_COMMAND = "decision post brief";

const RESEARCHER = "researcher";

const TITLE_PREFIX = "Decision: ";

const TITLE_LIMIT = 256;

const MODEL = /^[a-z0-9][a-z0-9._-]{0,99}$/;

export interface FiledBrief {
  readonly number: number;
  readonly url: string;
  readonly title: string;
  readonly body: string;
}

export interface BriefPorts extends SupersessionPorts, DedupePorts {
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly file: (issue: {
    title: string;
    body: string;
    label: string;
  }) => Promise<{ number: number; url: string }>;
  readonly record: (event: {
    number: number;
    label: string;
    role: string;
    session: string;
    writerModel: string;
  }) => Promise<{ ok: true } | { ok: false; message: string }>;
  readonly filedWithTitle: (
    title: string,
  ) => Promise<{ issues: readonly FiledBrief[] } | { error: string }>;
  readonly briefRecorded: (number: number) => Promise<boolean>;
}

export interface BriefOptions {
  readonly supersedes?: number;
  readonly researchFirst?: boolean;
  readonly dedupe?: boolean;
}

export interface PostedBrief {
  readonly number: number;
  readonly url: string;
  readonly category: BriefCategory;
  readonly title: string;
}

function incomplete(missing: readonly MissingField[]): string {
  const lines = missing.map(({ field, reason }) => {
    const heading =
      BRIEF_FIELDS.find((entry) => entry.key === field)?.heading ?? field;
    return `- ${heading}: ${reason}`;
  });
  return `The brief is incomplete, so nothing is filed. Fix each field, then rerun:\n${lines.join("\n")}`;
}

export function sameModelFamily(first: string, second: string): boolean {
  return modelFamilyOf(first) === modelFamilyOf(second);
}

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

function titleOf(brief: DecisionBrief): string {
  return `${TITLE_PREFIX}${brief.question.replace(/\s+/g, " ").trim()}`;
}

function refuseLongTitle(title: string): void {
  if (title.length > TITLE_LIMIT) {
    throw new DecisionError(
      incomplete([
        {
          field: "question",
          reason: `the issue title would be ${title.length} characters, and GitHub allows at most ${TITLE_LIMIT}. Shorten the question so the title fits.`,
        },
      ]),
    );
  }
}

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
  const title = titleOf(brief);
  refuseLongTitle(title);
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
  const rendered = renderBrief(sender, writer, text);
  const resumed =
    supersedes === undefined
      ? undefined
      : await filedAlready(
          ports,
          title,
          text,
          options.dedupe === true ? supersedes : undefined,
        );
  await guardDuplicate(ports, options, resumed, brief.unblocks[0]);
  const filed =
    resumed ??
    (await ports.file({ title, body: rendered, label: BRIEF_LABEL }));
  if (resumed === undefined || !(await ports.briefRecorded(filed.number))) {
    await recordBrief(ports, filed, brief, writer);
  }
  await replace(ports, sender, filed, options);
  return {
    number: filed.number,
    url: filed.url,
    category: brief.category,
    title,
  };
}

async function guardDuplicate(
  ports: BriefPorts,
  options: BriefOptions,
  resumed: { number: number } | undefined,
  parent: number | undefined,
): Promise<void> {
  if (options.dedupe === true && resumed === undefined) {
    await refuseDuplicate(ports, parent, options.supersedes);
  }
}

async function replace(
  ports: BriefPorts,
  sender: Sender,
  filed: { number: number; url: string },
  { supersedes, dedupe }: BriefOptions,
): Promise<void> {
  if (supersedes === undefined) {
    return;
  }
  if (
    dedupe !== true ||
    !(await ports.supersessionRecorded(filed.number, supersedes))
  ) {
    await recordSupersession(ports, filed, supersedes);
  }
  if (dedupe === true) {
    await closeSuperseded(ports, sender, filed, supersedes);
  }
}

async function filedAlready(
  ports: BriefPorts,
  title: string,
  text: string,
  replaced: number | undefined,
): Promise<{ number: number; url: string } | undefined> {
  const listed = await ports.filedWithTitle(title);
  if ("error" in listed) {
    throw new DecisionError(listed.error);
  }
  const digest = briefDigest(text);
  const match = listed.issues.find(
    (issue) =>
      issue.number !== replaced &&
      issue.title === title &&
      briefDigest(briefTextOf(issue.body)) === digest,
  );
  return match === undefined
    ? undefined
    : { number: match.number, url: match.url };
}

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
