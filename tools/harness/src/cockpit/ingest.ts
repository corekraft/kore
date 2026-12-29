export const INGEST_AUDIENCE = "undercurrent-cockpit";

const INGEST_HOSTS = {
  nonprod: "undercurrent.platform.nonprod.corekraft.ca",
  prod: "undercurrent.platform.corekraft.ca",
} as const;

const INGEST_PATH = "/api/cockpit/snapshots";

export type IngestAddress =
  { ok: true; url: string } | { ok: false; problem: string };

export function ingestUrlOf(env: {
  COCKPIT_TARGET?: string;
  COCKPIT_INGEST_URL?: string;
}): IngestAddress {
  if (env.COCKPIT_TARGET === undefined && env.COCKPIT_INGEST_URL) {
    return { ok: true, url: env.COCKPIT_INGEST_URL };
  }
  if (env.COCKPIT_TARGET === undefined) {
    return {
      ok: false,
      problem:
        "Neither COCKPIT_TARGET nor COCKPIT_INGEST_URL is set. Set COCKPIT_TARGET to nonprod or prod, or set COCKPIT_INGEST_URL, then run the command again. Nothing is posted.",
    };
  }
  const target = env.COCKPIT_TARGET;
  if (target === "nonprod" || target === "prod") {
    return { ok: true, url: `https://${INGEST_HOSTS[target]}${INGEST_PATH}` };
  }
  return {
    ok: false,
    problem: `COCKPIT_TARGET is "${target}", which is not a target. Set it to nonprod or prod, or unset it to use COCKPIT_INGEST_URL if it is set, then run the command again. Nothing is posted.`,
  };
}

export type Fetch = (
  input: string | URL,
  init?: RequestInit,
) => Promise<Response>;

type Env = Readonly<Record<string, string | undefined>>;

export type TokenResult =
  { ok: true; token: string } | { ok: false; problem: string };

export type PostResult =
  { ok: true; status: number } | { ok: false; problem: string };

export async function requestOidcTokenOf(
  env: Env,
  fetch: Fetch,
): Promise<TokenResult> {
  const requestUrl = env.ACTIONS_ID_TOKEN_REQUEST_URL;
  const requestToken = env.ACTIONS_ID_TOKEN_REQUEST_TOKEN;
  if (!requestUrl) {
    return {
      ok: false,
      problem:
        "ACTIONS_ID_TOKEN_REQUEST_URL is not set. The token comes from the GitHub Actions runner, so run this in a workflow with id-token: write permission.",
    };
  }
  if (!requestToken) {
    return {
      ok: false,
      problem:
        "ACTIONS_ID_TOKEN_REQUEST_TOKEN is not set. The token comes from the GitHub Actions runner, so run this in a workflow with id-token: write permission.",
    };
  }
  const url = new URL(requestUrl);
  url.searchParams.set("audience", INGEST_AUDIENCE);
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { authorization: `Bearer ${requestToken}` },
    });
  } catch (error) {
    return {
      ok: false,
      problem: `Could not request the GitHub OIDC token: ${messageOf(error)}. Check the runner, then run the command again.`,
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      problem: `The GitHub OIDC token request failed with status ${response.status}. Check that the workflow grants id-token: write.`,
    };
  }
  const body: unknown = await response.json().catch(() => null);
  const value = (body as { value?: unknown } | null)?.value;
  if (typeof value !== "string") {
    return {
      ok: false,
      problem:
        "The GitHub OIDC token request returned no token value. Check the runner, then run the command again.",
    };
  }
  return { ok: true, token: value };
}

export async function postSnapshotOf(input: {
  url: string;
  token: string;
  body: string;
  fetch: Fetch;
}): Promise<PostResult> {
  let response: Response;
  try {
    response = await input.fetch(input.url, {
      method: "POST",
      headers: {
        authorization: `Bearer ${input.token}`,
        "content-type": "application/json",
      },
      body: input.body,
    });
  } catch (error) {
    return {
      ok: false,
      problem: `Could not post the snapshot to Undercurrent: ${messageOf(error)}. Check the network, then run the command again.`,
    };
  }
  if (!response.ok) {
    return {
      ok: false,
      problem: `Undercurrent refused the snapshot with status ${response.status}. Check the ingest route, then run the command again.`,
    };
  }
  return { ok: true, status: response.status };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
