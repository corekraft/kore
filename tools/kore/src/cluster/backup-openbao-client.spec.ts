import { expect, test, vi } from "vitest";
import { openbaoClient } from "./backup-openbao.js";
import { OpenBaoCaFileError } from "./backup-openbao-tls.js";

const SNAPSHOT = Buffer.from("raft snapshot bytes");
const TOKEN = ["hvs", "fake-client-token"].join(".");
const JWT = ["fake", "service-account-jwt"].join(".");
const ADDRESS = "http://openbao.example:8200";
const CAUSE = "connect ECONNREFUSED 10.0.0.5:8200";
const CUT = "the body ended before its end";
const STORED = "the job stored nothing";
const ACTION =
  "check KORE_OPENBAO_ADDR and that the OpenBao pod runs. The daily job has no NetworkPolicy of its own, and no policy in the openbao namespace blocks port 8200";
const ANSWER =
  "check that KORE_OPENBAO_ADDR points at OpenBao and that no proxy answers for it, then run the snapshot again";

function unreachable(cause: string): TypeError {
  return Object.assign(new TypeError("fetch failed"), {
    cause: new Error(cause),
  });
}

function cutBody(): TypeError {
  return Object.assign(new TypeError("terminated"), {
    cause: new Error(CUT),
  });
}

function answering(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
    arrayBuffer: async () => SNAPSHOT,
  } as unknown as Response;
}

function cutAnswer(): Response {
  return {
    ok: true,
    status: 200,
    json: async () => {
      throw cutBody();
    },
    arrayBuffer: async () => {
      throw cutBody();
    },
  } as unknown as Response;
}

function clientWith(fetch: ReturnType<typeof vi.fn>, address = ADDRESS) {
  return openbaoClient(address, fetch as unknown as typeof globalThis.fetch);
}

async function messageOf(call: Promise<unknown>): Promise<string> {
  const error: unknown = await call.catch((caught: unknown) => caught);
  return (error as Error).message;
}

test("login posts the job's token and the role, and returns the client token that OpenBao issues", async () => {
  const fetch = vi.fn(async () => answering({ auth: { client_token: TOKEN } }));
  const client = clientWith(fetch, `${ADDRESS}/`);
  await expect(client.login(JWT, "kore-openbao-snapshot")).resolves.toBe(TOKEN);
  expect(fetch).toHaveBeenCalledWith(`${ADDRESS}/v1/auth/kubernetes/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jwt: JWT, role: "kore-openbao-snapshot" }),
    redirect: "error",
  });
});

test("a refused login names the step, the role, the HTTP status and the fix, and never the response text", async () => {
  const fetch = vi.fn(
    async () => new Response(`denied, token ${TOKEN}`, { status: 403 }),
  );
  const message = await messageOf(
    clientWith(fetch).login(JWT, "kore-openbao-snapshot"),
  );
  expect(message).toBe(
    `OpenBao refused the Kubernetes login as kore-openbao-snapshot (HTTP 403); check that the role exists and is bound to the ServiceAccount of this job; ${STORED}`,
  );
  expect(message).not.toContain(TOKEN);
});

test("a login answer with no client token names the step, the role and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => answering({ auth: {} }));
  const message = await messageOf(
    clientWith(fetch).login(JWT, "kore-openbao-snapshot"),
  );
  expect(message).toBe(
    `OpenBao answered the Kubernetes login as kore-openbao-snapshot with no client token; ${ANSWER}; ${STORED}`,
  );
});

test("a login answer that is not JSON names the step and the fix, and quotes no part of the answer", async () => {
  const fetch = vi.fn(
    async () => new Response(`denied, token ${TOKEN}`, { status: 200 }),
  );
  const message = await messageOf(
    clientWith(fetch).login(JWT, "kore-openbao-snapshot"),
  );
  expect(message).toBe(
    `OpenBao's answer to the Kubernetes login at ${ADDRESS} is not JSON; ${ANSWER}; ${STORED}`,
  );
  expect(message).not.toContain(TOKEN);
});

test("a login whose answer is cut names the step, the cause and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => cutAnswer());
  const message = await messageOf(
    clientWith(fetch).login(JWT, "kore-openbao-snapshot"),
  );
  expect(message).toBe(
    `OpenBao's answer to the Kubernetes login at ${ADDRESS} was cut (${CUT}); ${ACTION}; ${STORED}`,
  );
});

test("a login that cannot reach OpenBao names the step, the address, the cause and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => {
    throw unreachable(CAUSE);
  });
  const message = await messageOf(
    clientWith(fetch, `${ADDRESS}/`).login(JWT, "kore-openbao-snapshot"),
  );
  expect(message).toBe(
    `OpenBao did not answer the Kubernetes login at ${ADDRESS} (${CAUSE}); ${ACTION}; ${STORED}`,
  );
});

test("the snapshot is read as the bytes OpenBao sends, with the token in its header", async () => {
  const fetch = vi.fn(async () => answering(undefined));
  await expect(clientWith(fetch).snapshot(TOKEN)).resolves.toEqual(SNAPSHOT);
  expect(fetch).toHaveBeenCalledWith(
    `${ADDRESS}/v1/sys/storage/raft/snapshot`,
    {
      headers: { "X-Vault-Token": TOKEN },
      redirect: "error",
    },
  );
});

test("a Raft snapshot read that OpenBao refuses names the step, the HTTP status and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => answering(undefined, 403));
  const message = await messageOf(clientWith(fetch).snapshot(TOKEN));
  expect(message).toBe(
    `OpenBao refused the Raft snapshot read (HTTP 403); check that the snapshot role may read sys/storage/raft/snapshot, then run the snapshot again; ${STORED}`,
  );
  expect(message).not.toContain(TOKEN);
});

test("a Raft snapshot read whose answer is cut names the step, the cause and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => cutAnswer());
  const message = await messageOf(clientWith(fetch).snapshot(TOKEN));
  expect(message).toBe(
    `OpenBao's answer to the Raft snapshot read at ${ADDRESS} was cut (${CUT}); ${ACTION}; ${STORED}`,
  );
});

test("a Raft snapshot read that cannot reach OpenBao names the step, the address, the cause and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => {
    throw unreachable(CAUSE);
  });
  const message = await messageOf(clientWith(fetch).snapshot(TOKEN));
  expect(message).toBe(
    `OpenBao did not answer the Raft snapshot read at ${ADDRESS} (${CAUSE}); ${ACTION}; ${STORED}`,
  );
});

test("a transport error that echoes the token of the snapshot read names no token", async () => {
  const fetch = vi.fn(async () => {
    throw unreachable(`socket reset while sending ${TOKEN}`);
  });
  const message = await messageOf(clientWith(fetch).snapshot(TOKEN));
  expect(message).toBe(
    `OpenBao did not answer the Raft snapshot read at ${ADDRESS} (socket reset while sending <redacted>); ${ACTION}; ${STORED}`,
  );
  expect(message).not.toContain(TOKEN);
});

test("a CA file the job cannot read reaches the caller unchanged, and is not reported as a failed OpenBao answer", async () => {
  const refusal = new OpenBaoCaFileError(
    "KORE_OPENBAO_CA_FILE names the CA file /ca.crt, which the job cannot read (ENOENT): mount a readable CA file of the OpenBao listener there, then run the snapshot again; the job stored nothing",
  );
  const fetch = vi.fn(async () => {
    throw refusal;
  });
  await expect(
    clientWith(fetch).login(JWT, "kore-openbao-snapshot"),
  ).rejects.toBe(refusal);
});

test("the server version is the one the seal status reports, read without a token", async () => {
  const fetch = vi.fn(async () => answering({ version: "2.7.3" }));
  await expect(clientWith(fetch).version()).resolves.toBe("2.7.3");
  expect(fetch).toHaveBeenCalledWith(`${ADDRESS}/v1/sys/seal-status`, {
    redirect: "error",
  });
});

test("a seal status that OpenBao refuses names the step, the HTTP status and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => new Response("unavailable", { status: 503 }));
  const message = await messageOf(clientWith(fetch).version());
  expect(message).toBe(
    `OpenBao refused the seal status read (HTTP 503); check that the OpenBao pod is ready and unsealed, then run the snapshot again; ${STORED}`,
  );
});

test("a seal status answer that is not JSON names the step and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(
    async () => new Response(`unsealed, token ${TOKEN}`, { status: 200 }),
  );
  const message = await messageOf(clientWith(fetch).version());
  expect(message).toBe(
    `OpenBao's answer to the seal status read at ${ADDRESS} is not JSON; ${ANSWER}; ${STORED}`,
  );
  expect(message).not.toContain(TOKEN);
});

test("a seal status answer that is cut names the step, the cause and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => cutAnswer());
  const message = await messageOf(clientWith(fetch).version());
  expect(message).toBe(
    `OpenBao's answer to the seal status read at ${ADDRESS} was cut (${CUT}); ${ACTION}; ${STORED}`,
  );
});

test("a seal status with no version names the step and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => answering({}));
  const message = await messageOf(clientWith(fetch).version());
  expect(message).toBe(
    `OpenBao's seal status read names no version; ${ANSWER}; ${STORED}`,
  );
});

test("a seal status read that cannot reach OpenBao names the step, the address, the cause and the fix, and the job stores nothing", async () => {
  const fetch = vi.fn(async () => {
    throw unreachable(CAUSE);
  });
  const message = await messageOf(clientWith(fetch).version());
  expect(message).toBe(
    `OpenBao did not answer the seal status read at ${ADDRESS} (${CAUSE}); ${ACTION}; ${STORED}`,
  );
});
