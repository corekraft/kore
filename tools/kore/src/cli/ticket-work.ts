import type { CommandContext } from "./context.js";
import { stringFlag, type ParsedArgs } from "./flags.js";
import {
  discoverEndpoints,
  pollForToken,
  requestDeviceCode,
  type GrantClient,
  type GrantClock,
  type GrantHttp,
} from "./login-device-grant.js";
import { print } from "./output.js";
import { readWorkState, refusalFor } from "./ticket-work-reply.js";
import {
  liveIssuerHttp,
  liveServiceHttp,
  type ServiceHttp,
  type ServiceTarget,
} from "./ticket-work-transport.js";

export interface TicketWorkDeps extends GrantClock {
  issuerHttp: GrantHttp;
  openService(target: ServiceTarget): Promise<ServiceHttp>;
  announce(line: string): void;
}

export interface TicketCall {
  command: string;
  route: string;
  closes: boolean;
}

const giveTicket: TicketCall = {
  command: "kore ticket-work",
  route: "work",
  closes: false,
};
const closeTicket: TicketCall = {
  command: "kore ticket-work-close",
  route: "work/close",
  closes: true,
};

const terminalClient: GrantClient = {
  clientId: "kore-terminal",
  command: "kore ticket-work",
};
const defaultAddress = "127.0.0.1:8443";

export function liveTicketWorkDeps(): TicketWorkDeps {
  return {
    issuerHttp: liveIssuerHttp(),
    openService: liveServiceHttp,
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    announce: (line) => {
      process.stderr.write(`${line}\n`);
    },
  };
}

export function requiredFlag(
  call: TicketCall,
  parsed: ParsedArgs,
  name: string,
  placeholder: string,
  hint: string,
): string {
  const value = stringFlag(parsed, name);
  if (value === undefined) {
    throw new Error(`${call.command} needs --${name} ${placeholder}. ${hint}`);
  }
  return value;
}

function ticketOf(call: TicketCall, text: string | undefined): number {
  if (text === undefined || !/^[1-9]\d*$/.test(text)) {
    throw new Error(
      `The ticket must be a positive whole number, such as 1234, and it is ${JSON.stringify(text ?? "missing")}. Run ${call.command} <sandbox id> <ticket number> with the number of the ticket.`,
    );
  }
  return Number(text);
}

export async function signIn(
  deps: TicketWorkDeps,
  issuer: string,
  command: string = terminalClient.command,
): Promise<string> {
  const client: GrantClient = { clientId: terminalClient.clientId, command };
  const endpoints = await discoverEndpoints(deps.issuerHttp, issuer, client);
  const device = await requestDeviceCode(deps.issuerHttp, endpoints, client);
  deps.announce(
    `Open ${device.verificationUri} and enter the code ${device.userCode}. The code expires in ${device.expiresIn} seconds.`,
  );
  const granted = await pollForToken(
    deps.issuerHttp,
    endpoints,
    device,
    deps,
    client,
  );
  return granted.accessToken;
}

async function sendTicketCall(
  call: TicketCall,
  context: CommandContext,
  deps: TicketWorkDeps,
): Promise<number> {
  const { parsed, json } = context;
  const sandbox = parsed.positional[0];
  if (sandbox === undefined) {
    throw new Error(
      `${call.command} needs the id of an agent sandbox and a ticket number: run ${call.command} <sandbox id> <ticket number>, such as ${call.command} sbx-1 1234.`,
    );
  }
  const ticket = ticketOf(call, parsed.positional[1]);
  const target: ServiceTarget = {
    service: requiredFlag(
      call,
      parsed,
      "service",
      "<url>",
      "Name the URL of agent-runtime as its certificate names it, such as https://agent-runtime.example.",
    ),
    address: stringFlag(parsed, "address") ?? defaultAddress,
    ca: requiredFlag(
      call,
      parsed,
      "ca",
      "<pem file>",
      "Give the PEM file of the authority of the service.",
    ),
  };
  const issuer = requiredFlag(
    call,
    parsed,
    "issuer",
    "<url>",
    "Name the realm URL of the identity provider, such as https://identity.example/realms/platform.",
  );
  const token = await signIn(deps, issuer);
  const service = await deps.openService(target);
  const reply = await service.post(
    `/api/v1/agent-sandboxes/${encodeURIComponent(sandbox)}/${call.route}`,
    {
      accept: "application/json",
      "content-type": "application/json",
      authorization: `Bearer ${token}`,
    },
    JSON.stringify({ ticket }),
  );
  if (reply.status !== 200) {
    throw new Error(refusalFor(reply.status, reply.body, call.closes));
  }
  print(readWorkState(reply.body, ticket, call.closes), json);
  return 0;
}

export async function ticketWorkCommand(
  context: CommandContext,
  deps: TicketWorkDeps = liveTicketWorkDeps(),
): Promise<number> {
  return sendTicketCall(giveTicket, context, deps);
}

export async function ticketWorkCloseCommand(
  context: CommandContext,
  deps: TicketWorkDeps = liveTicketWorkDeps(),
): Promise<number> {
  return sendTicketCall(closeTicket, context, deps);
}
