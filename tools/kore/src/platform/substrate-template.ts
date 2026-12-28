import { loadYaml } from "../config/index.js";
import type { GoldenNamespaces } from "./substrate-golden.js";

const missingYamlPackage =
  "Cannot read the rendered chart of Agent Substrate: the package yaml is not installed. Elsewhere, run npm ci in tools/kore, then run the command again.";

export interface RenderedSubstrate {
  templateName: string;
  namespaces: GoldenNamespaces;
}

interface Manifest {
  kind?: unknown;
  metadata?: { name?: unknown; namespace?: unknown };
  data?: Record<string, unknown>;
}

const setupConfigMapName = "substrate-setup";
const actorTemplateKey = "actor-template.json";
const ledgerName = "golden-snapshot-digests";
const recordCronJobName = "golden-digest-record";
const templatePattern = /^sandbox-[0-9a-f]{12}$/;

export async function renderedSubstrate(
  manifests: string,
): Promise<RenderedSubstrate> {
  const items = await parseManifests(manifests);
  const setup = findManifest(items, "ConfigMap", setupConfigMapName);
  if (setup === undefined) {
    throw new Error(
      `The rendered chart kore-agent-substrate has no ConfigMap ${setupConfigMapName}, so the start cannot name the sandbox template. Set sandbox.image to the sandbox image with its digest, so that the chart renders the setup.`,
    );
  }
  return {
    templateName: actorTemplateName(setup),
    namespaces: {
      cron: namespaceOf(items, "CronJob", recordCronJobName),
      ledger: namespaceOf(items, "ConfigMap", ledgerName),
    },
  };
}

async function parseManifests(manifests: string): Promise<Manifest[]> {
  const { parseAllDocuments } = await loadYaml(missingYamlPackage);
  const documents = parseAllDocuments(manifests);
  const broken = documents.find((document) => document.errors.length > 0);
  if (broken !== undefined) {
    throw new Error(
      `The rendered chart kore-agent-substrate did not render as YAML manifests (${broken.errors[0]?.message}). Run helm template for it, then fix the chart before the start runs.`,
    );
  }
  return documents
    .map((document) => document.toJS() as Manifest | null)
    .filter((item): item is Manifest => item !== null);
}

function findManifest(
  items: readonly Manifest[],
  kind: string,
  name: string,
): Manifest | undefined {
  return items.find(
    (item) => item.kind === kind && item.metadata?.name === name,
  );
}

function namespaceOf(
  items: readonly Manifest[],
  kind: string,
  name: string,
): string {
  const namespace = findManifest(items, kind, name)?.metadata?.namespace;
  if (typeof namespace !== "string") {
    throw new Error(
      `The rendered chart kore-agent-substrate has no ${kind} ${name} with a namespace, so the start cannot find it. Check the chart with helm template for kore-agent-substrate.`,
    );
  }
  return namespace;
}

function actorTemplateName(setup: Manifest): string {
  const text = setup.data?.[actorTemplateKey];
  const name = typeof text === "string" ? templateNameOf(text) : undefined;
  if (name === undefined || !templatePattern.test(name)) {
    throw new Error(
      `The ConfigMap ${setupConfigMapName} holds ${actorTemplateKey} with metadata.name ${JSON.stringify(name)}, and it must be sandbox- followed by 12 hexadecimal characters. Set that name in infra/charts/platform-substrate/templates/agent-runtime-sandboxes.yaml, then run kore platform up --environment local again.`,
    );
  }
  return name;
}

function templateNameOf(text: string): string | undefined {
  try {
    const parsed = JSON.parse(text) as { metadata?: { name?: unknown } };
    return typeof parsed.metadata?.name === "string"
      ? parsed.metadata.name
      : undefined;
  } catch {
    return undefined;
  }
}
