import { join } from "node:path";

const CREDENTIAL = "agent-runtime-client-secret";
const TIMEOUT_MS = 10_000;
const CLIENT_REFUSED = [400, 401, 403];

export interface TokenClient {
  tokenUrl: string;
  clientId: string;
}

export interface AnswerDeps {
  readFile: (path: string) => Promise<string>;
  fetch: typeof fetch;
}

export type TokenAnswer =
  { accessToken: string; expiresIn: number } | { error: string };

const codeOf = (error: unknown) =>
  (error as NodeJS.ErrnoException | undefined)?.code;

const kindOf = (error: unknown) => {
  const { name: kind, cause } = error as Error;
  return [kind, codeOf(cause)].filter(Boolean).join(" ");
};

export async function tokenAnswer(
  deps: AnswerDeps,
  client: TokenClient,
  credentials: string,
): Promise<TokenAnswer> {
  let secret = "";
  try {
    secret = (await deps.readFile(join(credentials, CREDENTIAL))).trim();
  } catch (error) {
    if (codeOf(error) !== "ENOENT") {
      return {
        error: `Cannot read the credential ${CREDENTIAL}: ${codeOf(error)}. Check the credential settings of the unit, then restart it.`,
      };
    }
  }
  if (secret === "") {
    return {
      error: `The credential ${CREDENTIAL} is absent or empty. A person seals the client secret on this host, then restarts the unit.`,
    };
  }
  try {
    const response = await deps.fetch(client.tokenUrl, {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: new URLSearchParams({
        grant_type: "client_credentials",
        client_id: client.clientId,
        client_secret: secret,
      }),
    });
    if (CLIENT_REFUSED.includes(response.status)) {
      return {
        error: `The token endpoint refused the client with status ${response.status}. Check that the client is on and that the credential holds its current secret.`,
      };
    }
    if (!response.ok) {
      return {
        error: `The token endpoint answered with status ${response.status}. Check the token URL and the endpoint, then ask again.`,
      };
    }
    const body = (await response.json()) as Record<string, unknown>;
    const { access_token: accessToken, expires_in: expiresIn } = body;
    if (typeof accessToken === "string" && typeof expiresIn === "number") {
      return { accessToken, expiresIn };
    }
  } catch (error) {
    return {
      error: `The token endpoint gave no token answer (${kindOf(error)}). Check the token URL and the network, then ask again.`,
    };
  }
  return {
    error:
      "The token endpoint answered with no access token. Check the token URL, then ask again.",
  };
}
