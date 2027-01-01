import { describe, expect, it } from "vitest";
import {
  SandboxBadAnswer,
  SandboxRefusal,
  sandboxClient,
  type AgentSandbox,
  type AgentSandboxList,
  type SandboxClient,
  type SandboxFetch,
} from "./sandbox-client.js";

const BASE_URL = ["https://agent-runtime", "example", "test"].join(".");
const TOKEN = ["test", "token", "7385"].join("-");
const AUTHORIZATION = ["Bearer", TOKEN].join(" ");
const SANDBOX_ID = "0b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a";
const OTHER_ID = "1b7e2c4a-6f1d-4e8b-9a3c-5d2f1e0c9b8a";

const SANDBOX: AgentSandbox = {
  id: SANDBOX_ID,
  suborg: "factory",
  lane: "writer",
  product: "kore",
  idea: "7385",
  holder: "holder-1",
  state: "HELD",
  size: { name: "writer-4gi", vcpu: 4, memoryGiB: 6 },
  startedAt: "2026-12-30T22:00:00Z",
  links: {
    telemetry: ["https://telemetry", "example", "test/sandbox-1"].join("."),
    transcript: ["https://transcript", "example", "test/sandbox-1"].join("."),
  },
};

const START_BODY = {
  suborg: "factory",
  lane: "writer",
  product: "kore",
  idea: "7385",
  holder: "holder-1",
  live: false,
};
const START_REQUEST = { idempotencyKey: "start-key-1", ...START_BODY };

interface Answer {
  status?: number;
  body?: unknown;
  text?: string;
  headers?: Record<string, string>;
  error?: unknown;
}

type Call = { url: string; init: RequestInit };

function clientUsing(fetch: SandboxFetch, timeoutMs?: number): SandboxClient {
  return sandboxClient({
    baseUrl: BASE_URL,
    credential: () => AUTHORIZATION,
    fetch,
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
  });
}

function clientFor(answers: Answer[]) {
  const calls: Call[] = [];
  const fetch: SandboxFetch = async (url, init) => {
    const answer = answers.shift();
    if (answer === undefined) {
      throw new Error("unexpected call");
    }
    calls.push({ url, init });
    if (answer.error !== undefined) {
      throw answer.error;
    }
    const body = "text" in answer ? answer.text : JSON.stringify(answer.body);
    return new Response(body, {
      status: answer.status ?? 200,
      headers: answer.headers ?? { "content-type": "application/json" },
    });
  };
  return { client: clientUsing(fetch), calls };
}

async function caught(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (error: unknown) => error,
  );
}

describe("sandbox client requests", () => {
  it("start builds POST /api/v1/agent-sandboxes with the JSON body of the request", async () => {
    const { client, calls } = clientFor([{ status: 201, body: SANDBOX }]);
    expect(await client.start(START_REQUEST)).toEqual(SANDBOX);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe(`${BASE_URL}/api/v1/agent-sandboxes`);
    expect(calls[0]?.init.method).toBe("POST");
    expect(calls[0]?.init.headers).toEqual({
      Authorization: AUTHORIZATION,
      "Content-Type": "application/json",
      "Idempotency-Key": "start-key-1",
    });
    expect(typeof calls[0]?.init.body).toBe("string");
    expect(JSON.parse(calls[0]?.init.body as string)).toEqual(START_BODY);
  });

  it("get, list and stop build the GET, GET with ?suborg= and DELETE requests", async () => {
    const listAnswer: AgentSandboxList = {
      suborg: "factory",
      sandboxes: [SANDBOX],
      notices: [],
      ended: [],
    };
    const gone = { ...SANDBOX, state: "GONE" as const };
    const { client, calls } = clientFor([
      { status: 200, body: SANDBOX },
      { status: 200, body: listAnswer },
      { status: 200, body: gone },
    ]);
    expect(await client.get(SANDBOX_ID)).toEqual(SANDBOX);
    expect(await client.list("factory")).toEqual(listAnswer);
    expect(await client.stop(SANDBOX_ID)).toEqual(gone);
    expect(
      calls.map((call) => ({ url: call.url, method: call.init.method })),
    ).toEqual([
      {
        url: `${BASE_URL}/api/v1/agent-sandboxes/${SANDBOX_ID}`,
        method: "GET",
      },
      {
        url: `${BASE_URL}/api/v1/agent-sandboxes?suborg=factory`,
        method: "GET",
      },
      {
        url: `${BASE_URL}/api/v1/agent-sandboxes/${SANDBOX_ID}`,
        method: "DELETE",
      },
    ]);
  });

  it("a base URL that does not start with https:// is refused", () => {
    expect(() =>
      sandboxClient({
        baseUrl: "http://agent-runtime.example.test",
        credential: () => AUTHORIZATION,
        fetch: async () => new Response("{}"),
      }),
    ).toThrow(
      'Agent runtime base URL "http://agent-runtime.example.test" does not start with https://; pass an https baseUrl of agent-runtime.',
    );
  });
});

describe("sandbox client credential and refusals", () => {
  it("the client takes the credential from an injected function and puts it in the Authorization header, and never in a message", async () => {
    const refusal = {
      code: "SANDBOX_NOT_FOUND",
      message: "The agent sandbox is not there.",
      retry: false,
      detail: {},
    };
    const { client, calls } = clientFor([
      { status: 200, body: SANDBOX },
      { status: 404, body: refusal },
    ]);
    await client.get(SANDBOX_ID);
    expect(calls[0]?.init.headers).toEqual({ Authorization: AUTHORIZATION });
    const error = await caught(client.get(OTHER_ID));
    expect(error).toBeInstanceOf(SandboxRefusal);
    expect((error as Error).message).toBe(refusal.message);
    expect((error as Error).message).not.toContain(TOKEN);
  });

  it('the answer 410 with the code SANDBOX_EXPIRED gives the exact line "blocked: agent sandbox expired; start a new one with harness session spawn"', async () => {
    const message =
      "blocked: agent sandbox expired; start a new one with harness session spawn";
    const { client } = clientFor([
      {
        status: 410,
        body: { code: "SANDBOX_EXPIRED", message, retry: false, detail: {} },
      },
    ]);
    const error = await caught(client.get(SANDBOX_ID));
    expect(error).toBeInstanceOf(SandboxRefusal);
    expect((error as Error).message).toBe(message);
    expect((error as SandboxRefusal).code).toBe("SANDBOX_EXPIRED");
  });

  it("the answer 429 with the code QUOTA_EXCEEDED gives the message of the answer", async () => {
    const message =
      "blocked: quota of 3 agent sandboxes reached for suborg factory; archive a sandbox of the suborg or raise the quota in the settings";
    const { client } = clientFor([
      {
        status: 429,
        body: {
          code: "QUOTA_EXCEEDED",
          message,
          retry: false,
          detail: { suborg: "factory", quota: 3 },
        },
      },
    ]);
    const error = await caught(client.get(SANDBOX_ID));
    expect(error).toBeInstanceOf(SandboxRefusal);
    expect((error as Error).message).toBe(message);
    expect((error as SandboxRefusal).code).toBe("QUOTA_EXCEEDED");
  });
});

describe("sandbox client bad answers", () => {
  it.each([
    ["an HTML 502 answer", { status: 502, text: "<html>502</html>" }, 502],
    ["an empty 404 answer", { status: 404, text: "" }, 404],
    [
      "a JSON answer without code",
      { status: 404, body: { message: "no" } },
      404,
    ],
  ] as const)(
    "turns %s into a typed error with the status and a next step",
    async (_name, answer, status) => {
      const { client, calls } = clientFor([answer]);
      const error = await caught(client.start(START_REQUEST));
      expect(error).toBeInstanceOf(SandboxBadAnswer);
      expect(error).not.toBeInstanceOf(SyntaxError);
      expect(error).not.toBeInstanceOf(SandboxRefusal);
      expect(error).toMatchObject({
        status,
        nextStep: expect.stringMatching(/\S/u),
      });
      expect(calls).toHaveLength(1);
    },
  );
});

describe("sandbox client ids", () => {
  it("get and stop refuse an id that is not a UUID, such as .., before any fetch", async () => {
    const { client, calls } = clientFor([]);
    for (const call of [() => client.get(".."), () => client.stop("..")]) {
      const error = await caught(call());
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toContain("UUID");
    }
    expect(calls).toHaveLength(0);
  });

  it("get and stop accept an id in UUID form", async () => {
    const { client, calls } = clientFor([
      { status: 200, body: SANDBOX },
      { status: 200, body: SANDBOX },
    ]);
    expect(await client.get(SANDBOX_ID)).toEqual(SANDBOX);
    expect(await client.stop(SANDBOX_ID)).toEqual(SANDBOX);
    expect(calls).toHaveLength(2);
  });
});

describe("sandbox client time limit", () => {
  it("a call that does not answer within the time limit is aborted and rejected", async () => {
    let seen: AbortSignal | undefined;
    const fetch: SandboxFetch = (_url, init) => {
      seen = init.signal ?? undefined;
      return new Promise<Response>((_resolve, reject) =>
        init.signal?.addEventListener("abort", () =>
          reject(new Error("aborted")),
        ),
      );
    };
    const client = clientUsing(fetch, 20);
    const error = await caught(client.list("factory"));
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message).toContain("within 20 ms");
    expect(seen?.aborted).toBe(true);
  });
});

describe("sandbox client start retry", () => {
  it.each([
    ["a network error", new Error("connection reset")],
    ["an aborted call", new DOMException("aborted", "AbortError")],
  ])(
    "sends start again with the same Idempotency-Key after %s",
    async (_name, failure) => {
      const { client, calls } = clientFor([
        { error: failure },
        { status: 201, body: SANDBOX },
      ]);
      expect(await client.start(START_REQUEST)).toEqual(SANDBOX);
      expect(calls).toHaveLength(2);
      expect(
        calls.map((call) =>
          new Headers(call.init.headers).get("Idempotency-Key"),
        ),
      ).toEqual(["start-key-1", "start-key-1"]);
      expect(calls[1]?.init.body).toBe(calls[0]?.init.body);
    },
  );

  it("start retries a lost answer one time only", async () => {
    const { client, calls } = clientFor([
      { error: new Error("connection reset") },
      { error: new Error("connection reset") },
    ]);
    expect(await caught(client.start(START_REQUEST))).toBeInstanceOf(Error);
    expect(calls).toHaveLength(2);
  });

  it("start does not retry a refusal", async () => {
    const refusal = {
      code: "SANDBOX_CONFLICT",
      message: "An earlier start with this Idempotency-Key is not finished.",
      retry: false,
      detail: {},
    };
    const { client, calls } = clientFor([{ status: 409, body: refusal }]);
    const error = await caught(client.start(START_REQUEST));
    expect(error).toBeInstanceOf(SandboxRefusal);
    expect((error as Error).message).toBe(refusal.message);
    expect(calls).toHaveLength(1);
  });
});
