import type { Transport } from "./secrets-openbao-store.js";
import { limitedFetch } from "./secrets-outside-call.js";
import { SecretsServerFailure } from "./secrets-server-failure.js";
import { suborgNameRefusal } from "./secrets-token-request.js";

export interface LoginOptions {
  address: string;
  mount?: string;
  readServiceAccountToken: () => Promise<string>;
  transport?: Transport | undefined;
}

function roleFor(suborg: string): string {
  return `secrets-api-${suborg}`;
}

function checkSuborg(suborg: string): void {
  const isOneName =
    suborg !== "" && suborg !== "." && suborg !== ".." && !suborg.includes("/");
  if (!isOneName) {
    throw new SecretsServerFailure(
      `The suborg must be one name, such as acme. Rename "${suborg}".`,
      "other",
    );
  }
  const suborgRefusal = suborgNameRefusal(suborg);
  if (suborgRefusal !== undefined) {
    throw new SecretsServerFailure(suborgRefusal, "other");
  }
}

async function readToken(options: LoginOptions, role: string): Promise<string> {
  try {
    return await options.readServiceAccountToken();
  } catch {
    throw new SecretsServerFailure(
      `The server could not read its ServiceAccount token, so it cannot log in as ${role}. Check that the projected token file is mounted, then try again.`,
      "no-token",
    );
  }
}

async function postLogin(
  options: LoginOptions,
  role: string,
  jwt: string,
  transport: Transport,
): Promise<Response> {
  const base = options.address.replace(/\/+$/, "");
  const mount = options.mount ?? "kubernetes";
  const url = `${base}/v1/auth/${mount}/login`;
  try {
    return await transport(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role, jwt }),
    });
  } catch {
    throw new SecretsServerFailure(
      `OpenBao cannot be reached at ${base}, so the login as ${role} failed. Check the address and that OpenBao is running and unsealed, then try again.`,
      "unreachable",
    );
  }
}

async function loginAnswerOf(
  response: Response,
  role: string,
): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    throw new SecretsServerFailure(
      `OpenBao answered the login as ${role} with an answer that is not JSON. Check that the chart value \`openBao.address\` reaches OpenBao itself, not a proxy or an error page, then try again.`,
      "unreadable-answer",
    );
  }
}

export function kubernetesLoginFor(
  options: LoginOptions,
): (suborg: string) => Promise<string> {
  const transport: Transport =
    options.transport ?? ((input, init) => limitedFetch(input, init));
  return async (suborg) => {
    checkSuborg(suborg);
    const role = roleFor(suborg);
    const jwt = await readToken(options, role);
    const response = await postLogin(options, role, jwt, transport);
    if (!response.ok) {
      throw new SecretsServerFailure(
        `OpenBao refused the Kubernetes login as ${role} with status ${response.status}. Check that the role exists and binds the ServiceAccount of the server, then try again.`,
        "refused",
      );
    }
    const answer = await loginAnswerOf(response, role);
    const clientToken = (answer as { auth?: { client_token?: string } } | null)
      ?.auth?.client_token;
    if (clientToken === undefined || clientToken === "") {
      throw new SecretsServerFailure(
        `OpenBao answered the login as ${role} with no client token. Check the role and its bound ServiceAccount, then try again.`,
        "no-token",
      );
    }
    return clientToken;
  };
}
