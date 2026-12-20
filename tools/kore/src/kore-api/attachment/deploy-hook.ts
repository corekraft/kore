import { AdapterUnreachable, type ProductAdapter } from "./attach.js";
import type { DeployDecision } from "./deploy-decision.js";
import { runAttachStep } from "./deploy-step.js";
import type { ProductDeclaration } from "./model.js";
import {
  ServiceRecordRequestReader,
  type AttachmentRequest,
  type RequestReader,
} from "./request-reader.js";
import type { ReleaseFileReader } from "./release-file.js";
import { fileServiceFiles } from "./service-files.js";
import type { RecordStore } from "./store.js";

export interface AttachmentDeployDeps {
  reader: RequestReader;
  adapterFor: (product: string) => ProductAdapter;
  store: RecordStore;
  enabled: boolean;
  knownDomains: readonly string[];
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
    deps.knownDomains,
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

export interface AttachmentDepsInput {
  root: string;
  enabled: boolean;
  store: RecordStore;
  releases: ReleaseFileReader;
  digest: string;
  knownDomains: readonly string[];
}

export function attachmentDeps(
  input: AttachmentDepsInput,
): AttachmentDeployDeps {
  return {
    reader: new ServiceRecordRequestReader(
      productDeclarations,
      fileServiceFiles(input.root, input.releases, input.digest),
    ),
    adapterFor: () => unwiredAdapter,
    store: input.store,
    enabled: input.enabled,
    knownDomains: input.knownDomains,
  };
}
