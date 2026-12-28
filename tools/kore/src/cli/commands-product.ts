import { featureEnabled } from "../config/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag } from "./flags.js";
import {
  discoverEndpoints,
  pollForToken,
  requestDeviceCode,
  type GrantHttp,
} from "./login-device-grant.js";
import { print } from "./output.js";
import {
  attachmentEnabled,
  memoryStore,
  serviceStatusCommand,
  type RecordStore,
} from "../kore-api/index.js";

export async function serviceCommand(
  context: CommandContext,
  store: RecordStore = memoryStore(),
): Promise<number> {
  const { action, parsed, repository, environmentName } = context;
  if (action !== "status") {
    throw new Error(
      `kore service has one action, status, and got ${action ?? "none"}. Usage: kore service status <name>`,
    );
  }
  const name = parsed.positional[0];
  if (name === undefined) {
    throw new Error(
      "kore service status needs a service name. Usage: kore service status <name>",
    );
  }
  if (!attachmentEnabled(repository.environment)) {
    process.stdout.write(
      `Attachment is off in environment ${environmentName}: the feature "kore-api-attachment" is off, so kore service status reads no rows. Turn the feature on in the environment's overlay to read them.\n`,
    );
    return 0;
  }
  const records = await store.list();
  if (records.length === 0) {
    process.stdout.write(
      `No attachment records for service ${name}: no persistent attachment store is wired yet, so kore service status reads none. Records appear once the attachment store is wired.\n`,
    );
    return 1;
  }
  const result = serviceStatusCommand(name, records);
  process.stdout.write(result.text);
  return result.code;
}

export { ticketWorkCloseCommand, ticketWorkCommand } from "./ticket-work.js";
export { consentStopCommand } from "./consent-stop.js";

export const loginFlag = "kore-login";

export interface LoginDeps {
  http: GrantHttp;
  now(): number;
  sleep(ms: number): Promise<void>;
  announce(line: string): void;
}

async function jsonReply(response: Response): Promise<{
  status: number;
  body: unknown;
}> {
  return {
    status: response.status,
    body: await response.json().catch(() => null),
  };
}

export function liveLoginDeps(): LoginDeps {
  return {
    http: {
      get: async (url) =>
        jsonReply(
          await fetch(url, { headers: { accept: "application/json" } }),
        ),
      postForm: async (url, form) =>
        jsonReply(
          await fetch(url, {
            method: "POST",
            headers: {
              accept: "application/json",
              "content-type": "application/x-www-form-urlencoded",
            },
            body: new URLSearchParams(form),
          }),
        ),
    },
    now: () => Date.now(),
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    announce: (line) => {
      process.stderr.write(`${line}\n`);
    },
  };
}

export async function loginCommand(
  context: CommandContext,
  deps: LoginDeps = liveLoginDeps(),
): Promise<number> {
  const { repository, environmentName, parsed, json } = context;
  if (!featureEnabled(repository.environment, loginFlag)) {
    throw new Error(
      `kore login is off in environment ${environmentName}: the feature "${loginFlag}" is off in its overlay. The flag is turned on only after its activation; see infra/catalog/flags.yaml.`,
    );
  }
  const issuer = stringFlag(parsed, "issuer");
  if (issuer === undefined) {
    throw new Error(
      "kore login needs --issuer <url>: name the identity provider's realm URL, such as https://identity.example/realms/kore.",
    );
  }
  const endpoints = await discoverEndpoints(deps.http, issuer);
  const device = await requestDeviceCode(deps.http, endpoints);
  deps.announce(
    `Open ${device.verificationUri} and enter the code ${device.userCode}. The code expires in ${device.expiresIn} seconds.`,
  );
  const token = await pollForToken(deps.http, endpoints, device, deps);
  print({ login: "approved", tokenExpiresIn: token.expiresIn }, json);
  return 0;
}
