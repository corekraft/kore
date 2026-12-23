import { join } from "node:path";

const CREDENTIAL = "agent-runtime-client-secret";
const TIMEOUT_MS = 10_000;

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

export async function tokenAnswer(
  deps: AnswerDeps,
  client: TokenClient,
  credentials: string,
): Promise<TokenAnswer> {
  const secret = await deps.readFile(join(credentials, CREDENTIAL)).then(
    (text) => text.trim(),
    () => "",
  );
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
    if (!response.ok) {
      return {
        error: `The token endpoint refused the client with status ${response.status}. Check that the client is on and that the credential holds its current secret.`,
      };
    }
    const body = (await response.json()) as Record<string, unknown>;
    const { access_token: accessToken, expires_in: expiresIn } = body;
    if (typeof accessToken === "string" && typeof expiresIn === "number") {
      return { accessToken, expiresIn };
    }
  } catch {}
  return {
    error:
      "The token endpoint gave no token answer. Check the token URL and the network, then ask again.",
  };
}
