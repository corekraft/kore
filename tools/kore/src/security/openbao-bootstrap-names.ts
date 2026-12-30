import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Environment } from "../config/index.js";

const operatorLoginFile = "openbao-operator-login.yaml";
const namedPath =
  /\\"(auth\/kubernetes\/role|sys\/policies\/acl)\/([a-z0-9][a-z0-9-]*)\\"/g;

export interface LoginNames {
  roles: string[];
  policies: string[];
}

interface OperatorLoginValues {
  server?: { ha?: { raft?: { config?: string } } };
}

export async function loginNamesOf(
  root: string,
  environment: Environment,
): Promise<LoginNames> {
  const path = (environment.componentValues?.openbao ?? []).find((entry) =>
    entry.endsWith(`/${operatorLoginFile}`),
  );
  if (path === undefined) {
    throw new Error(
      `The OpenBao bootstrap login needs ${operatorLoginFile} among the openbao values of environment ${environment.name}, and it lists none. Add it to componentValues.openbao in infra/environments/${environment.name}/environment.yaml, then run the command again.`,
    );
  }
  const values = JSON.parse(
    await readFile(join(root, path), "utf8"),
  ) as OperatorLoginValues;
  const config = values.server?.ha?.raft?.config ?? "";
  const roles = new Set<string>();
  const policies = new Set<string>();
  for (const match of config.matchAll(namedPath)) {
    const name = match[2] ?? "";
    if (match[1] === "auth/kubernetes/role") {
      roles.add(name);
    } else {
      policies.add(name);
    }
  }
  return { roles: [...roles], policies: [...policies] };
}
