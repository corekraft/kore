import {
  adapterForDeps,
  type AdapterFor,
  type ProductEndpoints,
  type ReadFlagsYaml,
} from "./adapter-for.js";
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
  adapterFor: AdapterFor;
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
  endpoints?: ProductEndpoints;
  readFlagsYaml?: ReadFlagsYaml;
}

export function attachmentDeps(
  input: AttachmentDepsInput,
): AttachmentDeployDeps {
  return {
    reader: new ServiceRecordRequestReader(
      productDeclarations,
      fileServiceFiles(input.root, input.releases, input.digest),
    ),
    adapterFor: adapterForDeps(input.endpoints, input.readFlagsYaml),
    store: input.store,
    enabled: input.enabled,
    knownDomains: input.knownDomains,
  };
}
