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
import type { AsyncRecordStore } from "./store.js";

export interface AttachmentDeployDeps {
  reader: RequestReader;
  adapterFor: (product: string) => ProductAdapter;
  store: AsyncRecordStore;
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
  store: AsyncRecordStore,
  releases: ReleaseFileReader,
  digest: string,
): AttachmentDeployDeps {
  return {
    reader: new ServiceRecordRequestReader(
      productDeclarations,
      fileServiceFiles(root, releases, digest),
    ),
    adapterFor: () => unwiredAdapter,
    store,
    enabled,
  };
}
