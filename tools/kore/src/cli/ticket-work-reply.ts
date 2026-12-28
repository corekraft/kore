export interface WorkState {
  ticket: number;
  state: string;
  code: string | null;
  digest: string | null;
  path?: string;
  next?: string;
}

const signInStep =
  "Run the command again and confirm the sign-in in the browser.";
const unknownStep =
  "Read the message of the service, then run the command again. If it fails again, ask the owner of agent-runtime; the service log names the cause.";
const resultStep =
  "The service refused the result of the ticket. Read the code, then ask the owner of agent-runtime.";
const retryStep =
  "Run the command again. If it fails again, ask the owner of agent-runtime; the service log names the cause.";
const closedStep =
  "The ticket is closed, so the same agent sandbox takes a new ticket number. Run kore ticket-work <sandbox id> <new ticket number> to send the next ticket.";
const closedTakenStep =
  "The result of this ticket was already taken, so the ticket needs no close. Run kore ticket-work <sandbox id> <new ticket number> to send the next ticket.";

const nextSteps: Record<string, string> = {
  WORK_OFF:
    "The work of tickets is off in agent-runtime. Ask the owner of agent-runtime to turn its flag on.",
  WORK_SANDBOX:
    "The agent sandbox cannot take a ticket. Check its id and that it is running, then run the command again.",
  WORK_TICKET:
    "The service does not take this ticket number. Check the number, then run the command again.",
  WORK_BUSY:
    "The agent sandbox does not take this ticket. Do what the message of the service says.",
  WORK_TAKEN:
    "The result of this ticket was already taken in the agent sandbox. Run the command with a new ticket number.",
  WORK_CLOSE_OFF:
    "The close of a ticket is off in agent-runtime, so nothing was closed. Ask the owner of agent-runtime to turn its flag on.",
  WORK_RUNS:
    "The ticket still runs, so the service closes nothing. Read its state with the same ticket number, then close it once it is no longer working.",
  WORK_RESULT_UNTAKEN:
    "The checked result of this ticket is not taken yet, so the service closes nothing. Fetch it with GET .../work/result, then close the ticket.",
  WORK_OTHER_TICKET:
    "The ticket number is not the one that the work of the agent sandbox holds. Send the ticket number that the last work answer named.",
  WORK_SOURCE: `The service could not read the source of the ticket. ${retryStep}`,
  WORK_SOURCE_SIZE:
    "Do what the message of the service says. If you cannot, the owner of agent-runtime raises the limit or docs/ gets smaller.",
  WORK_FILES:
    "The section Files of the ticket names a path that a fixed rule refuses, so no work started. Remove that path from the section Files, then send the ticket again.",
  WORK_RELAY: `The relay into the agent sandbox failed. ${retryStep}`,
  WORK_OWNER:
    "The service has no owner login, so it refuses the ticket of a person. Ask the owner of agent-runtime to set the file owner-login of the ConfigMap agent-runtime-person, then restart the service.",
  WORK_SECRET:
    "The service found a secret in the result of an earlier ticket. End the agent sandbox, then end the session in the account settings.",
  WORK_REFUSED:
    "The relay refused the start and nothing runs. Read the message of the service, correct that cause, then run the same command again.",
  WORK_NOT_STARTED:
    "The work did not start. Run the command again to start it.",
  WORK_EMPTY:
    "The work ended with no changed file. One ticket for each sandbox, and a new ticket needs a new sandbox.",
  WORK_LOST:
    "The work was lost when the agent sandbox stopped. One ticket for each sandbox, and a new ticket needs a new sandbox.",
  RESULT_SECRET:
    "End the agent sandbox, then end the session in the account settings.",
};

export function nextStepFor(code: string): string {
  return (
    nextSteps[code] ?? (code.startsWith("RESULT_") ? resultStep : unknownStep)
  );
}

function fieldOf(body: unknown, name: string): unknown {
  return (body as Record<string, unknown> | null)?.[name];
}

function textOf(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function readWorkState(
  body: unknown,
  ticket: number,
  closed = false,
): WorkState {
  const state = textOf(fieldOf(body, "state"));
  if (state === null) {
    throw new Error(
      `The reply of the ticket work names no state. Send a reply with the string state, such as {"ticket": ${ticket}, "state": "working"}, or check the version of agent-runtime.`,
    );
  }
  const replied = fieldOf(body, "ticket");
  if (replied !== ticket) {
    throw new Error(
      `The reply is for ticket ${String(replied)}, not ${ticket}. Run the command again; if the reply names another ticket each time, ask the owner of agent-runtime.`,
    );
  }
  const code = textOf(fieldOf(body, "code"));
  const digest = textOf(fieldOf(body, "digest"));
  const path = textOf(fieldOf(body, "path"));
  const named = path === null ? {} : { path };
  if (code === null) {
    return { ticket, state, code, digest, ...named };
  }
  const next = closed ? closedStep : nextStepFor(code);
  return { ticket, state, code, digest, ...named, next };
}

function stepOf(status: number, code: string | null, closed: boolean): string {
  if (status === 401) {
    return signInStep;
  }
  if (code === null) {
    return unknownStep;
  }
  return closed && code === "WORK_TAKEN" ? closedTakenStep : nextStepFor(code);
}

export function refusalFor(
  status: number,
  body: unknown,
  closed = false,
): string {
  const code = textOf(fieldOf(body, "code"));
  const message = textOf(fieldOf(body, "message"));
  const named = code === null ? "" : ` ${code}`;
  const said = message === null ? "" : ` The service said: ${message}`;
  return `The service answered ${status}${named}. ${stepOf(status, code, closed)}${said}`;
}
