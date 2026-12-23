import { parseArgs } from "node:util";

export interface ClientInputs {
  namespace: string;
  name: string;
}

const dnsLabel = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

function parseFlags(argv: readonly string[]) {
  try {
    return parseArgs({
      args: [...argv],
      options: {
        namespace: { type: "string" },
        request: { type: "string" },
      },
      strict: true,
    }).values;
  } catch (error) {
    throw new Error(
      `${error instanceof Error ? error.message : String(error)}. The client takes --namespace and --request: pass only those flags, or set KORE_BACKUP_NAMESPACE and KORE_BACKUP_REQUEST instead. A request names no cluster, so remove --clusters and KORE_BACKUP_CLUSTERS.`,
    );
  }
}

function checkDnsLabel(value: string, flag: string, variable: string): string {
  if (!dnsLabel.test(value)) {
    throw new Error(
      `the ${flag} value "${value}" is not a DNS-1123 label, so it cannot name a path in the API: pass ${flag} or set ${variable} to lowercase letters, digits and hyphens, at most 63 characters, starting and ending with a letter or digit`,
    );
  }
  return value;
}

export function clientInputs(
  argv: readonly string[],
  env: NodeJS.ProcessEnv,
): ClientInputs {
  const values = parseFlags(argv);
  const namespace = checkDnsLabel(
    values.namespace ??
      env["KORE_BACKUP_NAMESPACE"] ??
      refuse(
        "No namespace given. Pass --namespace or set KORE_BACKUP_NAMESPACE to the namespace of the release.",
      ),
    "--namespace",
    "KORE_BACKUP_NAMESPACE",
  );
  const name = checkDnsLabel(
    values.request ??
      env["KORE_BACKUP_REQUEST"] ??
      refuse(
        "No request name given. Pass --request or set KORE_BACKUP_REQUEST to the name of this run's request.",
      ),
    "--request",
    "KORE_BACKUP_REQUEST",
  );
  return { namespace, name };
}

function refuse(message: string): never {
  throw new Error(message);
}
