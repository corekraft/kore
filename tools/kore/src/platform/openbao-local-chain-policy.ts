import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { parse } from "yaml";

export const bootstrapPolicyValues =
  "infra/environments/local/values/openbao-operator-login.yaml";

const blockStart = 'initialize "bootstrap-policy"';
const policyLiteral = /policy = "((?:[^"\\]|\\.)*)"/;

export function policyOfConfig(config: string): string {
  const start = config.indexOf(blockStart);
  const literal =
    start < 0 ? undefined : policyLiteral.exec(config.slice(start));
  if (literal?.[1] === undefined) {
    throw new Error(
      `The config holds no initialize block named bootstrap-policy with a policy string. The file ${bootstrapPolicyValues} must hold it. Nothing is compared.`,
    );
  }
  return JSON.parse(`"${literal[1]}"`) as string;
}

function childrenOf(node: unknown): unknown[] {
  if (Array.isArray(node)) {
    return node;
  }
  if (node !== null && typeof node === "object") {
    return Object.values(node);
  }
  return [];
}

function configHolding(node: unknown): string | undefined {
  if (typeof node === "string") {
    return node.includes(blockStart) ? node : undefined;
  }
  for (const child of childrenOf(node)) {
    const found = configHolding(child);
    if (found !== undefined) {
      return found;
    }
  }
  return undefined;
}

export function policyOfValues(values: string): string {
  const config = configHolding(parse(values));
  if (config === undefined) {
    throw new Error(
      `No server config in ${bootstrapPolicyValues} holds the initialize block named bootstrap-policy. Add it there, then run the chain again. Nothing is compared.`,
    );
  }
  return policyOfConfig(config);
}

export async function readBootstrapPolicy(root: string): Promise<string> {
  return policyOfValues(
    await readFile(join(root, bootstrapPolicyValues), "utf8"),
  );
}
