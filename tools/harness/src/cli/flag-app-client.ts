export type FlagAppFetch = (
  input: string,
  init?: RequestInit,
) => Promise<Response>;

export interface FlagAppConnection {
  baseUrl: string;
  token: string;
  fetch: FlagAppFetch;
  newKey: () => string;
}

export interface Refusal {
  status?: number;
  code: string;
  message: string;
  retry: boolean;
  detail: Record<string, unknown>;
}

export type FlagAppOutcome =
  { ok: true; body: unknown } | { ok: false; refusal: Refusal };

export interface FlagAppWrite {
  method: "PUT" | "POST" | "DELETE";
  path: string;
}

const UNREACHABLE_CODE = "UNREACHABLE";

export function flagPath(app: string, flag: string): string {
  return `/apps/${encodeURIComponent(app)}/flags/${encodeURIComponent(flag)}`;
}

export function flagAppClient(connection: FlagAppConnection) {
  return {
    read(app: string, flag: string): Promise<FlagAppOutcome> {
      return send(connection, "GET", flagPath(app, flag), undefined, false);
    },
    history(app: string, flag: string): Promise<FlagAppOutcome> {
      return send(
        connection,
        "GET",
        `${flagPath(app, flag)}/history`,
        undefined,
        false,
      );
    },
    notices(app: string): Promise<FlagAppOutcome> {
      return send(
        connection,
        "GET",
        `/apps/${encodeURIComponent(app)}/return-notices`,
        undefined,
        false,
      );
    },
    write(route: FlagAppWrite, body: unknown): Promise<FlagAppOutcome> {
      return send(connection, route.method, route.path, body, true);
    },
  };
}

async function send(
  connection: FlagAppConnection,
  method: string,
  path: string,
  body: unknown,
  write: boolean,
): Promise<FlagAppOutcome> {
  const headers: Record<string, string> = {
    accept: "application/json",
    authorization: `Bearer ${connection.token}`,
  };
  if (write) {
    headers["content-type"] = "application/json";
    headers["idempotency-key"] = connection.newKey();
  }
  let response: Response;
  try {
    response = await connection.fetch(`${connection.baseUrl}/api/v1${path}`, {
      method,
      headers,
      ...(write ? { body: JSON.stringify(body) } : {}),
    });
  } catch (error) {
    return {
      ok: false,
      refusal: {
        code: UNREACHABLE_CODE,
        message: `Cannot reach the flag service at ${connection.baseUrl}: ${messageOf(error)}.`,
        retry: true,
        detail: {},
      },
    };
  }
  return answerOf(response);
}

async function answerOf(response: Response): Promise<FlagAppOutcome> {
  const text = await response.text();
  const parsed = parseJson(text);
  if (response.ok) {
    return parsed.ok
      ? { ok: true, body: parsed.value }
      : {
          ok: false,
          refusal: {
            status: response.status,
            code: "BODY_NOT_JSON",
            message: `The flag service answered status ${response.status} with a body that is not JSON.`,
            retry: response.status >= 500,
            detail: {},
          },
        };
  }
  return {
    ok: false,
    refusal: refusalOf(response.status, parsed.ok ? parsed.value : undefined),
  };
}

function refusalOf(status: number, body: unknown): Refusal {
  const fields = isRecord(body) ? body : {};
  if (
    typeof fields["code"] !== "string" ||
    typeof fields["message"] !== "string"
  ) {
    return {
      status,
      code: `HTTP_${status}`,
      message: `The flag service answered status ${status} without a refusal body.`,
      retry: status >= 500,
      detail: {},
    };
  }
  return {
    status,
    code: fields["code"],
    message: fields["message"],
    retry: fields["retry"] === true,
    detail: isRecord(fields["detail"]) ? fields["detail"] : {},
  };
}

function parseJson(text: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false };
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
