import { join, posix } from "node:path";
import { parseAllDocuments } from "yaml";
import { loadRepository } from "../../../src/config/index.js";
import { ProcessRunner } from "../../../src/runtime/index.js";
import {
  secretsServerSettings,
  type SecretsServerDeps,
  type Variables,
} from "../../../src/security/index.js";

export const madeUpDigest = `sha256:${"0".repeat(64)}`;

const madeUpSettings: Record<string, string> = {
  "image.repository": "registry.example.test/kore/secrets-api",
  "image.digest": madeUpDigest,
  flag: "on",
  environment: "local",
  "openBao.address": "https://openbao.example.test:8200",
  "keycloak.issuer": "https://sso.example.test/realms/kore",
  "keycloak.audience": "secrets-api",
  "keycloak.jwksUrl":
    "https://sso.example.test/realms/kore/protocol/openid-connect/certs",
};

const madeUpMapping = [
  { suborg: "acme", group: "acme-operators", roles: ["read"] },
];

export const otherMapping = [
  { suborg: "acme", group: "acme-readers", roles: ["read"] },
];

export const releaseRules = {
  deployment:
    "the render holds the Deployment `secrets-api` with its container",
  digest: "the container runs its image pinned by a sha256 digest",
  flag: "SECRETS_API_FLAG holds `on` or `off`",
} as const;

export async function renderSecretsApi(
  overrides: Record<string, string> = {},
  mapping: unknown[] = madeUpMapping,
): Promise<string> {
  const repository = await loadRepository("local");
  const settings = { ...madeUpSettings, ...overrides };
  const args = [
    "template",
    "secrets-api",
    join(repository.root, "apps/secrets-api/charts/workload"),
    "--set-json",
    `mapping=${JSON.stringify(mapping)}`,
  ];
  for (const [name, value] of Object.entries(settings)) {
    args.push("--set-string", `${name}=${value}`);
  }
  const { stdout } = await new ProcessRunner().run("helm", args, {
    capture: true,
  });
  return stdout;
}

interface EnvironmentEntry {
  name: string;
  value?: unknown;
}

interface Container {
  image: string;
  env?: EnvironmentEntry[];
}

interface RenderedDocument {
  kind?: string;
  metadata?: { name?: string };
  data?: Record<string, string>;
  spec?: {
    template?: {
      metadata?: { annotations?: Record<string, string> };
      spec?: { containers?: Container[] };
    };
  };
}

export function podAnnotation(
  rendered: string,
  name: string,
): string | undefined {
  const deployment = parseAllDocuments(rendered)
    .map((document) => document.toJS() as RenderedDocument | null)
    .find(
      (document) =>
        document?.kind === "Deployment" &&
        document.metadata?.name === "secrets-api",
    );
  return deployment?.spec?.template?.metadata?.annotations?.[name];
}

const mappingConfigMap = "secrets-api-mapping";
const openApiPath = "secrets-api.openapi.json";
const digestPinned = /@sha256:[0-9a-f]{64}$/;

function serverDeps(documents: (RenderedDocument | null)[]): SecretsServerDeps {
  const configMap = documents.find(
    (document) =>
      document?.kind === "ConfigMap" &&
      document.metadata?.name === mappingConfigMap,
  );
  return {
    readFile: (path) => {
      if (path === openApiPath) {
        return "{}";
      }
      const key = posix.basename(path);
      const text = configMap?.data?.[key];
      if (text === undefined) {
        throw new Error(
          `The render holds no mapping file at ${path}. Add the ConfigMap ${mappingConfigMap} with the key ${key}, then render again.`,
        );
      }
      return text;
    },
    fetch: async () => {
      throw new Error("The render check reads no signing keys.");
    },
    now: () => 0,
    log: () => undefined,
    openApiPath,
  };
}

export async function checkSecretsApiRelease(
  rendered: string,
): Promise<string[]> {
  const documents = parseAllDocuments(rendered).map(
    (document) => document.toJS() as RenderedDocument | null,
  );
  const deployment = documents.find(
    (document) =>
      document?.kind === "Deployment" &&
      document.metadata?.name === "secrets-api",
  );
  const container = deployment?.spec?.template?.spec?.containers?.[0];
  if (container === undefined) {
    return [releaseRules.deployment];
  }
  const variables: Variables = Object.fromEntries(
    (container.env ?? [])
      .filter((entry) => typeof entry.value === "string")
      .map((entry) => [entry.name, entry.value as string]),
  );
  const violations: string[] = [];
  if (!digestPinned.test(container.image)) {
    violations.push(releaseRules.digest);
  }
  if (
    variables.SECRETS_API_FLAG !== "on" &&
    variables.SECRETS_API_FLAG !== "off"
  ) {
    violations.push(releaseRules.flag);
  }
  try {
    secretsServerSettings(variables, serverDeps(documents));
  } catch (error) {
    violations.push(
      `the server refuses the render: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  return violations;
}

export const brokenReleaseRenders: ReadonlyArray<{
  description: string;
  values: Record<string, string>;
  breaks: string;
}> = [
  {
    description: "runs its image by tag, with no digest",
    values: { "image.digest": "" },
    breaks: releaseRules.digest,
  },
  {
    description: "sets the flag to a word that is neither on nor off",
    values: { flag: "maybe" },
    breaks: "SECRETS_API_FLAG",
  },
  {
    description: "leaves the flag empty",
    values: { flag: "" },
    breaks: "SECRETS_API_FLAG",
  },
  {
    description: "leaves the OpenBao address empty",
    values: { "openBao.address": "" },
    breaks: "SECRETS_API_OPENBAO_ADDRESS",
  },
  {
    description: "leaves the Keycloak issuer empty",
    values: { "keycloak.issuer": "" },
    breaks: "SECRETS_API_KEYCLOAK_ISSUER",
  },
  {
    description: "leaves the Keycloak audience empty",
    values: { "keycloak.audience": "" },
    breaks: "SECRETS_API_KEYCLOAK_AUDIENCE",
  },
  {
    description: "leaves the JWKS URL empty",
    values: { "keycloak.jwksUrl": "" },
    breaks: "SECRETS_API_KEYCLOAK_JWKS_URL",
  },
];
