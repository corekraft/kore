import { flagPath, type FlagAppWrite } from "./flag-app-client.js";

const DECLARE_USAGE =
  "Run `harness flag app declare --app <app> --flag <flag> --source <file|service> --owner <owner> --safety-pattern <pattern> --expires-on <date> --digest <digest> --reason <reason>`.";

export interface DeclareBody {
  kind: "staged";
  source: string;
  owner: string;
  safety_pattern: string;
  expires_on: string;
  digest: string;
  reason: string;
}

export type DeclareCall =
  { route: FlagAppWrite; body: DeclareBody } | { problem: string };

interface Address {
  app: string;
  flag: string;
}

interface Declaration {
  source: string;
  owner: string;
  safetyPattern: string;
  expiresOn: string;
  digest: string;
  reason: string;
}

export function declareCallOf(
  read: (key: string) => string | undefined,
): DeclareCall {
  const address = addressOf(read);
  if ("missing" in address) {
    return { problem: problemOf(address.missing) };
  }
  const declaration = declarationOf(read);
  if ("missing" in declaration) {
    return { problem: problemOf(declaration.missing) };
  }
  return {
    route: { method: "PUT", path: flagPath(address.app, address.flag) },
    body: bodyOf(declaration),
  };
}

function problemOf(name: string): string {
  return `Missing --${name}. ${DECLARE_USAGE}`;
}

function addressOf(
  read: (key: string) => string | undefined,
): Address | { missing: string } {
  const app = read("app");
  if (app === undefined) {
    return { missing: "app" };
  }
  const flag = read("flag");
  if (flag === undefined) {
    return { missing: "flag" };
  }
  return { app, flag };
}

function declarationOf(
  read: (key: string) => string | undefined,
): Declaration | { missing: string } {
  const source = read("source");
  if (source === undefined) {
    return { missing: "source" };
  }
  const owner = read("owner");
  if (owner === undefined) {
    return { missing: "owner" };
  }
  const safetyPattern = read("safety-pattern");
  if (safetyPattern === undefined) {
    return { missing: "safety-pattern" };
  }
  const expiresOn = read("expires-on");
  if (expiresOn === undefined) {
    return { missing: "expires-on" };
  }
  const digest = read("digest");
  if (digest === undefined) {
    return { missing: "digest" };
  }
  const reason = read("reason");
  if (reason === undefined) {
    return { missing: "reason" };
  }
  return { source, owner, safetyPattern, expiresOn, digest, reason };
}

function bodyOf(declaration: Declaration): DeclareBody {
  return {
    kind: "staged",
    source: declaration.source,
    owner: declaration.owner,
    safety_pattern: declaration.safetyPattern,
    expires_on: declaration.expiresOn,
    digest: declaration.digest,
    reason: declaration.reason,
  };
}
