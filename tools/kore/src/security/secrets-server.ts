import {
  handleSecretsRequest,
  type SecretDeleteStore,
  type TokenVerifier,
} from "./secrets-api.js";
import type { FirstValueFactsPort } from "./secrets-first-value-gate.js";
import {
  kubernetesLoginFor,
  type LoginOptions,
} from "./secrets-openbao-login.js";
import {
  openBaoSecretStore,
  SECRETS_API_FLAG,
  type Transport,
} from "./secrets-openbao-store.js";

export interface ServerOptions {
  verifier: TokenVerifier;
  openBaoAddress: string;
  readServiceAccountToken: LoginOptions["readServiceAccountToken"];
  transport?: Transport | undefined;
  openApiDocument: Record<string, unknown>;
  flagOn: () => boolean;
  firstValue: FirstValueFactsPort;
  log: (line: string) => void;
  maxBodyBytes: number;
}

export interface HttpRequest {
  method: string;
  url: string;
  authorization?: string | undefined;
  body: string;
  ifMatch?: string | undefined;
}

export interface HttpAnswer {
  status: number;
  body: string;
}

const suborgPrefix = /^\/v1\/suborgs\/([^/]+)\//;
const methods = ["GET", "PUT", "DELETE"] as const;

function jsonAnswer(status: number, body: unknown): HttpAnswer {
  return { status, body: JSON.stringify(body) };
}

function once<T>(run: () => Promise<T>): () => Promise<T> {
  let pending: Promise<T> | undefined;
  return () => {
    pending ??= run();
    return pending;
  };
}

function storeFor(suborg: string, options: ServerOptions): SecretDeleteStore {
  const login = kubernetesLoginFor({
    address: options.openBaoAddress,
    readServiceAccountToken: options.readServiceAccountToken,
    transport: options.transport,
  });
  const token = once(() =>
    login(suborg).catch((error: unknown) => {
      options.log(error instanceof Error ? error.message : "the login failed");
      throw error;
    }),
  );
  return openBaoSecretStore({
    address: options.openBaoAddress,
    token,
    flagOn: options.flagOn,
    transport: options.transport,
    suborg,
  });
}

const noSuborgMessage = "the path names no suborg, so no store serves it";
const noSuborgStore: SecretDeleteStore = {
  async write() {
    throw new Error(noSuborgMessage);
  },
  async list() {
    throw new Error(noSuborgMessage);
  },
  async currentVersion() {
    throw new Error(noSuborgMessage);
  },
  async delete() {
    throw new Error(noSuborgMessage);
  },
};

function isMethod(method: string): method is (typeof methods)[number] {
  return (methods as readonly string[]).includes(method);
}

function openApiAnswer(options: ServerOptions): HttpAnswer {
  if (!options.flagOn()) {
    return jsonAnswer(404, {
      error: `No route for GET /openapi.json. The secrets API is behind the flag \`${SECRETS_API_FLAG}\`, which is off in this environment, so it serves no document. Activate \`${SECRETS_API_FLAG}\` with \`harness flag activate\` after its live proof is recorded, then retry.`,
    });
  }
  return jsonAnswer(200, options.openApiDocument);
}

export async function answerRequest(
  request: HttpRequest,
  options: ServerOptions,
): Promise<HttpAnswer> {
  const path = request.url.split("?")[0] ?? "";
  if (request.method === "GET" && path === "/openapi.json") {
    return openApiAnswer(options);
  }
  if (!isMethod(request.method)) {
    return jsonAnswer(405, {
      error: `No method ${request.method} on the secrets API. Use GET, PUT or DELETE.`,
    });
  }
  if (Buffer.byteLength(request.body) > options.maxBodyBytes) {
    return jsonAnswer(413, {
      error: `The body is larger than ${options.maxBodyBytes} bytes. Send the value alone, in a JSON body of the size the route needs.`,
    });
  }
  const suborg = suborgPrefix.exec(path)?.[1];
  const store =
    suborg === undefined ? noSuborgStore : storeFor(suborg, options);
  const response = await handleSecretsRequest(
    {
      method: request.method,
      path,
      authorization: request.authorization,
      body: request.body,
      ifMatch: request.ifMatch,
    },
    {
      verifier: options.verifier,
      store,
      log: options.log,
      flagOn: options.flagOn,
      firstValue: options.firstValue,
    },
  );
  return jsonAnswer(response.status, response.body);
}
