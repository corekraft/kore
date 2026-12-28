import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";
import { refusalFor } from "./ticket-work-reply.js";
import {
  liveTicketWorkDeps,
  requiredFlag,
  signIn,
  type TicketCall,
  type TicketWorkDeps,
} from "./ticket-work.js";
import type { ServiceTarget } from "./ticket-work-transport.js";

const defaultAddress = "127.0.0.1:8443";

const stopCall: TicketCall = {
  command: "kore consent-stop",
  route: "consents/stop",
  closes: false,
};

function consentNumber(text: string | undefined): number {
  if (text === undefined || !/^[1-9]\d*$/.test(text)) {
    throw new Error(
      `The consent number must be a positive whole number, such as 1, and it is ${JSON.stringify(text ?? "missing")}. Run kore consent-stop <number> with the number of the consent.`,
    );
  }
  return Number(text);
}

export async function consentStopCommand(
  context: CommandContext,
  deps: TicketWorkDeps = liveTicketWorkDeps(),
): Promise<number> {
  const { parsed, json } = context;
  const number = consentNumber(parsed.positional[0]);
  const target: ServiceTarget = {
    service: requiredFlag(
      stopCall,
      parsed,
      "service",
      "<url>",
      "Name the URL of agent-runtime as its certificate names it, such as https://agent-runtime.example.",
    ),
    address: stringFlag(parsed, "address") ?? defaultAddress,
    ca: requiredFlag(
      stopCall,
      parsed,
      "ca",
      "<pem file>",
      "Give the PEM file of the authority of the service.",
    ),
  };
  const issuer = requiredFlag(
    stopCall,
    parsed,
    "issuer",
    "<url>",
    "Name the realm URL of the identity provider, such as https://identity.example/realms/platform.",
  );
  const token = await signIn(deps, issuer, stopCall.command);
  const service = await deps.openService(target);
  const reply = await service.post(
    `/api/v1/consents/${number}/stop`,
    { accept: "application/json", authorization: `Bearer ${token}` },
    "",
  );
  if (reply.status !== 200) {
    throw new Error(refusalFor(reply.status, reply.body));
  }
  print({ number, state: "stopped" }, json);
  return 0;
}
