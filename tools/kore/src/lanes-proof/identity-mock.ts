import {
  generateKeyPairSync,
  randomUUID,
  sign,
  type KeyObject,
} from "node:crypto";
import { createServer } from "node:http";
import { pathToFileURL } from "node:url";

type PublicJwk = JsonWebKey & { kid: string; alg: string; use: string };

const defaultUser = "lanes-proof-user";
const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString("base64url");

export class IdentityMock {
  readonly #issuer: string;
  readonly #privateKey: KeyObject;
  readonly #keyId = randomUUID();
  readonly #jwk: PublicJwk;

  constructor(issuer: string) {
    this.#issuer = issuer;
    const pair = generateKeyPairSync("rsa", { modulusLength: 2048 });
    this.#privateKey = pair.privateKey;
    this.#jwk = {
      ...pair.publicKey.export({ format: "jwk" }),
      kid: this.#keyId,
      alg: "RS256",
      use: "sig",
    };
  }

  keySet(): { keys: PublicJwk[] } {
    return { keys: [this.#jwk] };
  }

  token({ scopes, user }: { scopes: string[]; user: string }): string {
    const now = Math.floor(Date.now() / 1000);
    const signed = [
      encode({ alg: "RS256", typ: "JWT", kid: this.#keyId }),
      encode({
        iss: this.#issuer,
        aud: "lanes",
        azp: "lanes-proof",
        sub: user,
        scope: scopes.join(" "),
        iat: now,
        exp: now + 3600,
      }),
    ].join(".");
    const signature = sign("sha256", Buffer.from(signed), this.#privateKey);
    return `${signed}.${signature.toString("base64url")}`;
  }
}

export function answerOf(
  mock: IdentityMock,
  path: string,
  query: URLSearchParams,
): { status: number; type: string; body: string } {
  if (path === "/health") {
    return { status: 200, type: "text/plain", body: "ok\n" };
  }
  if (path === "/jwks") {
    return { status: 200, type: "application/json", body: JSON.stringify(mock.keySet()) };
  }
  if (path === "/token") {
    const scopes = (query.get("scope") ?? "").split(/[\s,]+/).filter(Boolean);
    if (scopes.length === 0) {
      return {
        status: 400,
        type: "text/plain",
        body: "No scope was given. Send the query scope=read, for example, or run `kore lanes-proof token --scopes read`.\n",
      };
    }
    const user = query.get("user") ?? defaultUser;
    return { status: 200, type: "text/plain", body: `${mock.token({ scopes, user })}\n` };
  }
  return {
    status: 404,
    type: "text/plain",
    body: `No route at ${path}. The routes are /health, /jwks and /token.\n`,
  };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  const issuer = process.env.ISSUER ?? "";
  if (issuer === "") {
    throw new Error(
      "ISSUER is not set. Set it in compose.yaml to the address Lanes reads, for example http://identity:8081.",
    );
  }
  const mock = new IdentityMock(issuer);
  createServer((request, response) => {
    const url = new URL(request.url ?? "/", "http://identity");
    const answer = answerOf(mock, url.pathname, url.searchParams);
    response.writeHead(answer.status, { "content-type": answer.type });
    response.end(answer.body);
  }).listen(Number(process.env.PORT ?? 8081), "0.0.0.0");
}
