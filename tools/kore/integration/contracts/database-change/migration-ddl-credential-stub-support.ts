import { randomBytes } from "node:crypto";
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";

export const service = "auth";
export const database = "auth";
export const unreadField = "unread-field-sentinel";
export const projectedToken = randomBytes(24).toString("base64url");
export const clientToken = `s.${randomBytes(12).toString("hex")}`;
export const stubPassword = randomBytes(18).toString("base64url");

const stubUsername = `v-${database}-ddl-${randomBytes(4).toString("hex")}`;
const loginPath = "/v1/auth/kubernetes/login";
const readPath = `/v1/database/creds/${database}-ddl`;
const revokeLeasePath = "/v1/sys/leases/revoke";
const revokeTokenPath = "/v1/auth/token/revoke-self";

export interface StubRequest {
  method: string;
  path: string;
  token: string | undefined;
  body: unknown;
}

export interface Stub {
  url: string;
  requests: StubRequest[];
  fail: { login?: number; read?: number; malformedLogin?: boolean };
  leaseId: string;
  close(): Promise<void>;
}

interface StubState {
  requests: StubRequest[];
  fail: Stub["fail"];
  leaseId: string;
}

interface Answer {
  status: number;
  payload?: unknown;
}

function readBody(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let text = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      text += chunk;
    });
    request.on("end", () => resolve(text));
    request.on("error", reject);
  });
}

function answer(request: StubRequest, state: StubState): Answer {
  const { method, path, token } = request;
  if (method === "POST" && path === loginPath) {
    if (state.fail.login !== undefined) {
      return { status: state.fail.login, payload: { errors: ["refused"] } };
    }
    if (state.fail.malformedLogin === true) {
      return { status: 200, payload: { auth: { lease_duration: 3600 } } };
    }
    return {
      status: 200,
      payload: { auth: { client_token: clientToken, lease_duration: 3600 } },
    };
  }
  if (method === "GET" && path === readPath) {
    if (state.fail.read !== undefined) {
      return { status: state.fail.read, payload: { errors: ["refused"] } };
    }
    if (token !== clientToken) {
      return { status: 403, payload: { errors: ["permission denied"] } };
    }
    return {
      status: 200,
      payload: {
        lease_id: state.leaseId,
        lease_duration: 900,
        renewable: false,
        warnings: [unreadField],
        data: {
          username: stubUsername,
          password: stubPassword,
          internal_note: unreadField,
        },
      },
    };
  }
  if (method === "PUT" && path === revokeLeasePath) {
    return { status: 204 };
  }
  if (method === "POST" && path === revokeTokenPath) {
    return { status: 204 };
  }
  return { status: 404, payload: { errors: ["no such path"] } };
}

function send(response: ServerResponse, { status, payload }: Answer): void {
  response.statusCode = status;
  if (payload === undefined) {
    response.end();
    return;
  }
  response.setHeader("Content-Type", "application/json");
  response.end(JSON.stringify(payload));
}

async function handle(
  incoming: IncomingMessage,
  response: ServerResponse,
  state: StubState,
): Promise<void> {
  const text = await readBody(incoming);
  const token = incoming.headers["x-vault-token"];
  const body: unknown = text === "" ? undefined : JSON.parse(text);
  const request: StubRequest = {
    method: incoming.method ?? "",
    path: incoming.url ?? "",
    token: typeof token === "string" ? token : undefined,
    body,
  };
  state.requests.push(request);
  send(response, answer(request, state));
}

function listen(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (address === null || typeof address === "string") {
        reject(new Error("the stub OpenBao did not bind a TCP port"));
        return;
      }
      resolve(address.port);
    });
  });
}

export async function startStub(): Promise<Stub> {
  const state: StubState = {
    requests: [],
    fail: {},
    leaseId: `database/creds/${database}-ddl/${randomBytes(8).toString("hex")}`,
  };
  const server = createServer((request, response) => {
    handle(request, response, state).catch((error: unknown) => {
      send(response, {
        status: 500,
        payload: {
          errors: [error instanceof Error ? error.message : String(error)],
        },
      });
    });
  });
  const port = await listen(server);
  return {
    url: `http://127.0.0.1:${port}`,
    requests: state.requests,
    fail: state.fail,
    leaseId: state.leaseId,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.closeAllConnections();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}
