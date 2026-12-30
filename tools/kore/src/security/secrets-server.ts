import type { IncomingMessage, ServerResponse } from "node:http";
import {
  handleSecretsRequest,
  type SecretDeleteStore,
  type TokenVerifier,
} from "./secrets-api.js";
import type {
  DrillValueHashPort,
  FirstValueFactsPort,
} from "./secrets-first-value-gate.js";
import {
  kubernetesLoginFor,
  type LoginOptions,
} from "./secrets-openbao-login.js";
import {
  openBaoSecretStore,
  SECRETS_API_FLAG,
  type Transport,
} from "./secrets-openbao-store.js";
import type { RestorableBackupPort } from "./secrets-restorable-backup.js";
import {
  failureDetail,
  SecretsServerFailure,
} from "./secrets-server-failure.js";

export interface ServerOptions {
  verifier: TokenVerifier;
  openBaoAddress: string;
  readServiceAccountToken: LoginOptions["readServiceAccountToken"];
  transport?: Transport | undefined;
  openApiDocument: Record<string, unknown>;
  flagOn: () => boolean;
  madeUpValues?: () => boolean;
  environment: string;
  firstValue: FirstValueFactsPort;
  drillValueHash: DrillValueHashPort;
  restorableBackup: RestorableBackupPort;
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
      options.log(`the login failed with ${failureDetail(error)}`);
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
    throw new SecretsServerFailure(noSuborgMessage);
  },
  async list() {
    throw new SecretsServerFailure(noSuborgMessage);
  },
  async currentVersion() {
    throw new SecretsServerFailure(noSuborgMessage);
  },
  async delete() {
    throw new SecretsServerFailure(noSuborgMessage);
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
      madeUpValues: options.madeUpValues,
      environment: options.environment,
      firstValue: options.firstValue,
      drillValueHash: options.drillValueHash,
      restorableBackup: options.restorableBackup,
    },
  );
  return jsonAnswer(response.status, response.body);
}

async function readBody(
  req: IncomingMessage,
  maxBytes: number,
): Promise<string> {
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of req) {
    const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
    chunks.push(buffer);
    total += buffer.length;
    if (total > maxBytes) {
      break;
    }
  }
  return Buffer.concat(chunks).toString("utf8");
}

async function answerIncoming(
  req: IncomingMessage,
  options: ServerOptions,
): Promise<HttpAnswer> {
  let body: string;
  try {
    body = await readBody(req, options.maxBodyBytes);
  } catch (error: unknown) {
    options.log(
      `the request body ended before it was complete with ${failureDetail(error)}`,
    );
    return jsonAnswer(400, {
      error:
        "The request body ended before it was complete. Send the request again with its whole body.",
    });
  }
  return answerRequest(
    {
      method: req.method ?? "",
      url: req.url ?? "",
      authorization: req.headers.authorization,
      ifMatch: req.headers["if-match"],
      body,
    },
    options,
  );
}

export function secretsListener(
  options: ServerOptions,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    const answer = await answerIncoming(req, options).catch(
      (error: unknown) => {
        options.log(
          `the request failed inside the server with ${failureDetail(error)}`,
        );
        return jsonAnswer(500, {
          error:
            "The secrets API failed inside the server. Check its log for the failure, then send the request again.",
        });
      },
    );
    res.statusCode = answer.status;
    res.setHeader("Content-Type", "application/json");
    res.end(answer.body);
  };
}
