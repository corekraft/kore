export const ROLE_VARIABLE = "KORE_ROLE";
export const NAME_VARIABLE = "KORE_AGENT";
export const MODEL_VARIABLE = "KORE_MODEL";
export const MAIN_SESSION = "the main session";

export interface SenderSession {
  readonly role: string;
  readonly name: string;
}

export interface Sender {
  readonly command: string;
  readonly session?: SenderSession;
}

type Environment = Readonly<Record<string, string | undefined>>;

const ROLE = /^[a-z][a-z0-9-]*$/;
const NAME = /^[a-z0-9_-]+$/;
const LINE =
  /^sender: (?:the main session|([a-z][a-z0-9-]*) ([a-z0-9_-]+)) \(([^()\r\n]+)\)(?:: .*)?$/;

export function senderFrom(
  env: Environment,
  command: string,
): Sender | { error: string } {
  const role = env[ROLE_VARIABLE] ?? "";
  const name = env[NAME_VARIABLE] ?? "";
  if (role === "") {
    return { command };
  }
  if (!ROLE.test(role)) {
    return {
      error: `${ROLE_VARIABLE} "${role}" is not a role name a sender line can carry: use lowercase letters, digits and "-", starting with a letter.`,
    };
  }
  if (name === "") {
    return {
      error: `${ROLE_VARIABLE} is "${role}" but ${NAME_VARIABLE} is not set, so the sender line cannot name the session. Spawn the session with \`harness session spawn\`, which sets both, then rerun.`,
    };
  }
  if (!NAME.test(name)) {
    return {
      error: `${NAME_VARIABLE} "${name}" is not a session name a sender line can carry: use lowercase letters, digits, "-" and "_".`,
    };
  }
  return { command, session: { role, name } };
}

export function formatSender(sender: Sender): string {
  const who =
    sender.session === undefined
      ? MAIN_SESSION
      : `${sender.session.role} ${sender.session.name}`;
  return `sender: ${who} (${sender.command})`;
}

export function readSender(body: string): Sender | undefined {
  const first = (body.split("\n", 1)[0] ?? "").replace(/\r$/, "");
  const match = LINE.exec(first);
  if (match === null) {
    return undefined;
  }
  const [, role, name, command] = match;
  if (command === undefined) {
    return undefined;
  }
  return role === undefined || name === undefined
    ? { command }
    : { command, session: { role, name } };
}

export function withoutSender(body: string): string {
  if (readSender(body) === undefined) {
    return body;
  }
  const newline = body.indexOf("\n");
  return newline === -1 ? "" : body.slice(newline + 1);
}

export const APPROVAL_REFUSAL =
  'The body has a line of guardrail approval syntax, "approve <rule>:...", which only a person may write. Remove that line and rerun.';

const APPROVAL = /^\s*approve\s+[^\s:]+:/im;

export function carriesApproval(body: string): boolean {
  return APPROVAL.test(body);
}

export type Signed = { readonly body: string } | { readonly error: string };

export type SignedMessage =
  | { readonly body: string; readonly sender: Sender }
  | { readonly error: string };

export function signedMessage(
  env: Environment,
  command: string,
  message: string,
): SignedMessage {
  const sender = senderFrom(env, command);
  if ("error" in sender) {
    return sender;
  }
  if (carriesApproval(message)) {
    return { error: APPROVAL_REFUSAL };
  }
  return { body: `${formatSender(sender)}: ${message}`, sender };
}

export function signedBody(
  env: Environment,
  command: string,
  body: string,
): Signed {
  const sender = senderFrom(env, command);
  if ("error" in sender) {
    return sender;
  }
  if (carriesApproval(body)) {
    return { error: APPROVAL_REFUSAL };
  }
  const line = formatSender(sender);
  return { body: body === "" ? line : `${line}\n${body}` };
}
