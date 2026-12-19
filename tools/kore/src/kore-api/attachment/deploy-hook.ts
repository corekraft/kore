import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import type { DeployDecision } from "./deploy-decision.js";
import { runAttachStep } from "./deploy-step.js";
import type { ProductDeclaration } from "./model.js";
import {
  ServiceRecordRequestReader,
  type AttachmentRequest,
  type RequestReader,
  type ServiceFiles,
} from "./request-reader.js";
import { memoryStore, type RecordStore } from "./store.js";

export interface AttachmentDeployDeps {
  reader: RequestReader;
  adapterFor: (product: string) => ProductAdapter;
  store: RecordStore;
  enabled: boolean;
}

export async function runAttachmentDeployStep(
  name: string,
  environment: string,
  deps: AttachmentDeployDeps,
): Promise<DeployDecision> {
  if (!deps.enabled) {
    return { kind: "proceed" };
  }
  const requests = await deps.reader.read(name);
  const inEnvironment = requests.filter(
    (request: AttachmentRequest) => request.environment === environment,
  );
  return runAttachStep(
    inEnvironment,
    deps.adapterFor,
    deps.store,
    deps.enabled,
  );
}

function unwired(product: string): { cause: string; nextStep: string } {
  return {
    cause: `The product ${product} has no transport yet, so the deploy step cannot reach it.`,
    nextStep: `Give ${product} a transport in its product adapter, then run the deploy again.`,
  };
}

export const unwiredAdapter: ProductAdapter = {
  async attach(request) {
    return { kind: "unreachable", ...unwired(request.product) };
  },
  async withdraw(request) {
    const { cause, nextStep } = unwired(request.product);
    throw new AdapterUnreachable(cause, nextStep);
  },
};

export const productDeclarations: readonly ProductDeclaration[] = [
  { product: "undercurrent", intake: "pushed", kinds: ["service", "agent"] },
  { product: "flags", intake: "pushed", kinds: ["service"] },
];

export function attachmentDeps(
  root: string,
  enabled: boolean,
): AttachmentDeployDeps {
  return {
    reader: new ServiceRecordRequestReader(
      productDeclarations,
      fileServiceFiles(root),
    ),
    adapterFor: () => unwiredAdapter,
    store: memoryStore(),
    enabled,
  };
}

function fileServiceFiles(root: string): ServiceFiles {
  return {
    async read(path) {
      try {
        return await readFile(join(root, path), "utf8");
      } catch (error) {
        if (isMissingFile(error)) {
          return undefined;
        }
        throw error;
      }
    },
    async hasFlagsFile() {
      return false;
    },
  };
}

function isMissingFile(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}
