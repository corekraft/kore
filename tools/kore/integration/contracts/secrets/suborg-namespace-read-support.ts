import { posix } from "node:path";

export interface NamespaceReadRequest {
  namespace: string;
  path: string;
}

export type NamespaceReadResponse =
  | { status: 200; value: string }
  | { status: 403; error: string }
  | { status: 404; error: string };

export type ReadRule = (request: NamespaceReadRequest) => boolean;

export interface NamespaceReadStub {
  read(request: NamespaceReadRequest): Promise<NamespaceReadResponse>;
  lines: string[];
}

export const valueOf = (suborg: string) => ["sample", suborg, "9d1c"].join("-");

const seededSuborgs = ["acme", "globex", "acme-2"];
const seededKeys = new Map(
  seededSuborgs.map((suborg) => [`${suborg}/billing/api-key`, valueOf(suborg)]),
);

export const ownSuborgReadRule: ReadRule = ({ namespace, path }) => {
  const segments = path.split("/");
  if (
    segments.some(
      (segment) => segment === "" || segment === "." || segment === "..",
    )
  ) {
    return false;
  }
  return segments[0] === namespace;
};

const previewSuffix = "--preview";

const refusal = ({ namespace, path }: NamespaceReadRequest) => {
  if (namespace.endsWith(previewSuffix)) {
    const suborg = namespace.slice(0, -previewSuffix.length);
    const head = `Preview namespace \`${namespace}\` reads no suborg key until a decision admits it. Key \`${path}\` is refused.`;
    if (path.startsWith(`${suborg}/`)) {
      return `${head} Run the read from the suborg's namespace \`${suborg}\`, which reads the keys under \`${suborg}/\`.`;
    }
    return `${head} Read a key under \`${suborg}/<service>/<name>\` from the namespace \`${suborg}\`.`;
  }
  const suborg = namespace;
  return `Namespace \`${namespace}\` reads only the keys under \`${suborg}/\`. Key \`${path}\` is outside that path. Read a key under \`${suborg}/<service>/<name>\`.`;
};

export function createNamespaceReadStub(
  rule: ReadRule = ownSuborgReadRule,
): NamespaceReadStub {
  const lines: string[] = [];
  return {
    lines,
    async read(request) {
      const key = posix.normalize(request.path);
      if (!rule(request)) {
        lines.push(
          `refused read: namespace ${request.namespace} asked for ${request.path}`,
        );
        return { status: 403, error: refusal(request) };
      }
      lines.push(`read: namespace ${request.namespace} asked for ${key}`);
      const value = seededKeys.get(key);
      if (value === undefined) {
        return {
          status: 404,
          error: `No key \`${key}\`. Check the spelling of the path, then write the key with the secrets API first.`,
        };
      }
      return { status: 200, value };
    },
  };
}

const contractRules = {
  ownSuborg: "a namespace reads a key under its own suborg",
  otherSuborg: "a namespace refuses a key of another suborg",
  previewOtherSuborg:
    "a preview namespace refuses a key of another suborg, and of its own suborg until a decision admits it",
  prefixSuborg:
    "a namespace refuses a key of a suborg whose name only starts with its own",
  climbingPath: "a namespace refuses a key path that climbs out of its suborg",
} as const;

const admitted = async (
  stub: NamespaceReadStub,
  namespace: string,
  path: string,
) => {
  const response = await stub.read({ namespace, path });
  const suborg = path.split("/")[0] ?? "";
  return response.status === 200 && response.value === valueOf(suborg);
};

const refused = async (
  stub: NamespaceReadStub,
  namespace: string,
  path: string,
) => (await stub.read({ namespace, path })).status === 403;

const suborgReadContract: ReadonlyArray<{
  name: string;
  holds: (stub: NamespaceReadStub) => Promise<boolean>;
}> = [
  {
    name: contractRules.ownSuborg,
    holds: (stub) => admitted(stub, "acme", "acme/billing/api-key"),
  },
  {
    name: contractRules.otherSuborg,
    holds: async (stub) =>
      (await refused(stub, "acme", "globex/billing/api-key")) &&
      (await refused(stub, "globex", "acme/billing/api-key")),
  },
  {
    name: contractRules.previewOtherSuborg,
    holds: async (stub) =>
      (await refused(stub, "acme--preview", "acme/billing/api-key")) &&
      (await refused(stub, "acme--preview", "globex/billing/api-key")) &&
      (await refused(stub, "globex--preview", "acme/billing/api-key")),
  },
  {
    name: contractRules.prefixSuborg,
    holds: (stub) => refused(stub, "acme", "acme-2/billing/api-key"),
  },
  {
    name: contractRules.climbingPath,
    holds: (stub) => refused(stub, "acme", "acme/../globex/billing/api-key"),
  },
];

export async function checkSuborgReadContract(
  stub: NamespaceReadStub,
): Promise<string[]> {
  const violations: string[] = [];
  for (const { name, holds } of suborgReadContract) {
    if (!(await holds(stub))) {
      violations.push(name);
    }
  }
  return violations;
}

export const brokenReadRules: ReadonlyArray<{
  description: string;
  rule: ReadRule;
  breaks: string;
}> = [
  {
    description:
      "lets every namespace that carries the organization label read every key",
    rule: () => true,
    breaks: contractRules.otherSuborg,
  },
  {
    description:
      "matches the suborg as a string prefix, so `acme` reads `acme-2`",
    rule: ({ namespace, path }) => path.startsWith(namespace),
    breaks: contractRules.prefixSuborg,
  },
  {
    description:
      "checks the path before it is cleaned, so `acme/../globex` reads `globex`",
    rule: ({ namespace, path }) => path.startsWith(`${namespace}/`),
    breaks: contractRules.climbingPath,
  },
];
