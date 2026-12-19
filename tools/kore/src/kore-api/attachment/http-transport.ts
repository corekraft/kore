import type { Transport } from "./pushed.js";

const replyTimeoutMilliseconds = 10000;

export function httpTransport(
  baseUrl: string,
  token: () => string,
  send: typeof fetch,
): Transport {
  return {
    async post(path, key, body) {
      const headers = {
        "Content-Type": "application/json",
        "Idempotency-Key": key,
        Authorization: `Bearer ${token()}`,
      };
      try {
        const response = await send(`${baseUrl}${path}`, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(replyTimeoutMilliseconds),
        });
        return { status: response.status, body: await jsonOrNull(response) };
      } catch {
        return { status: null, body: null };
      }
    },
  };
}

async function jsonOrNull(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}
