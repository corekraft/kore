export interface WorkloadShape {
  vcpu: number;
  memoryGiB: number;
  egress: string[];
  secrets: string[];
  timeLimitHours: number;
}

export interface SandboxStartWork {
  ticket: number;
  brief: string;
  state?: string;
}

export interface SandboxStartRequest {
  idempotencyKey: string;
  suborg: string;
  lane: string;
  product: string;
  idea: string;
  holder: string;
  live: boolean;
  signIn?: boolean;
  work?: SandboxStartWork;
  preset?: string;
  shape?: WorkloadShape;
  services?: string[];
}

export interface SandboxSize {
  name: string;
  vcpu: number;
  memoryGiB: number;
}

export interface SandboxLinks {
  telemetry: string;
  transcript: string;
}

export interface AgentSandbox {
  id: string;
  suborg: string;
  lane: string;
  product: string;
  idea: string;
  holder: string | null;
  state: "WARM" | "HELD" | "ARCHIVING" | "GONE";
  size: SandboxSize;
  startedAt: string;
  links: SandboxLinks;
  signIn?: boolean;
  runState?: "RUNNING" | "SUSPENDED";
  runVersion?: number;
  endWarning?: string | null;
  signInEnd?: string | null;
  archiveNote?: string | null;
  takesNewTickets?: boolean;
  step?: "waiting" | "granting" | "provisioning" | "ready" | "ended";
  waitReason?: string;
}

export interface WaitingSandbox {
  step: "waiting";
  waitReason: string;
}

export type SandboxStartAnswer = AgentSandbox | WaitingSandbox;

export interface SandboxNotice {
  id: string;
  sandboxId: string;
  message: string;
}

export interface EndedSandbox {
  id: string;
  suborg: string;
  lane: string;
  holder?: string | null;
  endedAt: string;
  signedOut: boolean;
  endedBecause?: "CRASHED" | "SUSPENDED" | "LOST" | null;
}

export interface AgentSandboxList {
  suborg: string;
  archiveNote?: string | null;
  sandboxes: AgentSandbox[];
  notices: SandboxNotice[];
  ended: EndedSandbox[];
}

export interface SandboxRefusalAnswer {
  code: string;
  message: string;
  retry: boolean;
  detail: Record<string, unknown>;
}

export class SandboxRefusal extends Error {
  readonly code: string;
  readonly retry: boolean;
  readonly detail: Record<string, unknown>;

  constructor(answer: SandboxRefusalAnswer) {
    super(answer.message);
    this.name = "SandboxRefusal";
    this.code = answer.code;
    this.retry = answer.retry;
    this.detail = answer.detail;
  }
}

export class SandboxBadAnswer extends Error {
  readonly status: number;
  readonly nextStep: string;

  constructor(status: number, detail: string) {
    const nextStep = nextStepFor(status);
    super(
      `The agent runtime answered status ${status} with ${detail}. ${nextStep}`,
    );
    this.name = "SandboxBadAnswer";
    this.status = status;
    this.nextStep = nextStep;
  }
}

export type SandboxFetch = (
  url: string,
  init: RequestInit,
) => Promise<Response>;

export interface SandboxClientOptions {
  baseUrl: string;
  credential: () => string | Promise<string>;
  fetch: SandboxFetch;
  timeoutMs?: number;
}

export interface SandboxClient {
  start(request: SandboxStartRequest): Promise<SandboxStartAnswer>;
  get(id: string): Promise<AgentSandbox>;
  list(suborg: string): Promise<AgentSandboxList>;
  stop(id: string): Promise<AgentSandbox>;
}

const SANDBOXES_PATH = "/api/v1/agent-sandboxes";
const DEFAULT_TIMEOUT_MS = 30_000;
const UUID_FORM =
  /^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/u;

function nextStepFor(status: number): string {
  if (status >= 500) {
    return "Check that the agent runtime service is up, then run the call again.";
  }
  if (status === 404) {
    return "Check KORE_AGENT_RUNTIME_URL and that the flag agent-runtime.sandbox-api is on, then run the call again.";
  }
  return "Check the call and the agent runtime service, then run the call again.";
}

function httpsBaseUrl(baseUrl: string): string {
  if (!baseUrl.startsWith("https://")) {
    throw new Error(
      `Agent runtime base URL "${baseUrl}" does not start with https://; set KORE_AGENT_RUNTIME_URL to the https URL of agent-runtime.`,
    );
  }
  return baseUrl.replace(/\/+$/, "");
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function checkSandboxId(id: string): void {
  if (!UUID_FORM.test(id)) {
    throw new Error(
      `The agent sandbox id "${id}" is not a UUID, so no request was sent. Pass the id from the start answer, such as 0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a.`,
    );
  }
}

async function jsonAnswer<T>(response: Response): Promise<T> {
  let payload: unknown;
  try {
    payload = JSON.parse(await response.text()) as unknown;
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw new SandboxBadAnswer(response.status, "a body that is not JSON");
    }
    throw error;
  }
  if (!response.ok) {
    if (isRecord(payload) && typeof payload["code"] === "string") {
      throw new SandboxRefusal(payload as unknown as SandboxRefusalAnswer);
    }
    throw new SandboxBadAnswer(
      response.status,
      "a refusal body with no string code",
    );
  }
  return payload as T;
}

function timeoutError(timeoutMs: number): Error {
  const error = new Error(
    `The agent runtime did not answer within ${timeoutMs} ms. Check that the agent runtime service is up, then run the call again.`,
  );
  error.name = "SandboxTimeout";
  return error;
}

async function attempt<T>(
  fetch: SandboxFetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      const error = timeoutError(timeoutMs);
      reject(error);
      controller.abort(error);
    }, timeoutMs);
  });
  const work = (async (): Promise<T> => {
    const response = await fetch(url, {
      ...init,
      signal: controller.signal,
    });
    return jsonAnswer<T>(response);
  })();
  try {
    return await Promise.race([work, expired]);
  } finally {
    clearTimeout(timer);
  }
}

export function sandboxClient({
  baseUrl,
  credential,
  fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
}: SandboxClientOptions): SandboxClient {
  const base = httpsBaseUrl(baseUrl);
  const authorization = async (): Promise<Record<string, string>> => ({
    Authorization: await credential(),
  });

  return {
    async start(request) {
      const { idempotencyKey, ...body } = request;
      const url = `${base}${SANDBOXES_PATH}`;
      const headers = {
        ...(await authorization()),
        "Content-Type": "application/json",
        "Idempotency-Key": idempotencyKey,
      };
      const send = () =>
        attempt<SandboxStartAnswer>(
          fetch,
          url,
          { method: "POST", headers, body: JSON.stringify(body) },
          timeoutMs,
        );
      try {
        return await send();
      } catch (error) {
        if (
          error instanceof SandboxRefusal ||
          error instanceof SandboxBadAnswer
        ) {
          throw error;
        }
        return await send();
      }
    },
    async get(id) {
      checkSandboxId(id);
      return attempt<AgentSandbox>(
        fetch,
        `${base}${SANDBOXES_PATH}/${encodeURIComponent(id)}`,
        { method: "GET", headers: await authorization() },
        timeoutMs,
      );
    },
    async list(suborg) {
      return attempt<AgentSandboxList>(
        fetch,
        `${base}${SANDBOXES_PATH}?suborg=${encodeURIComponent(suborg)}`,
        { method: "GET", headers: await authorization() },
        timeoutMs,
      );
    },
    async stop(id) {
      checkSandboxId(id);
      return attempt<AgentSandbox>(
        fetch,
        `${base}${SANDBOXES_PATH}/${encodeURIComponent(id)}`,
        { method: "DELETE", headers: await authorization() },
        timeoutMs,
      );
    },
  };
}
