import {
  acceptsKind,
  type MemberKind,
  type ProductDeclaration,
} from "./model.js";

export interface AttachmentRequest {
  member: string;
  memberKind: MemberKind;
  environment: string;
  product: string;
  domain?: string;
}

export interface RequestReader {
  read(name: string): Promise<AttachmentRequest[]>;
}

export interface ServiceFiles {
  read(path: string): Promise<string | undefined>;
  hasFlagsFile(name: string): Promise<boolean>;
}

const FLAGS_PRODUCT = "flags";

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const fieldOf = (value: unknown, key: string): unknown =>
  isRecord(value) ? value[key] : undefined;

const isNameList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === "string");

function parseRecord(text: string, path: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(
      `The service record at ${path} is not JSON. Write it in JSON syntax, as the other records in infra/services do.`,
    );
  }
}

function domainOf(value: unknown, path: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string") {
    throw new Error(
      `The service record at ${path} has a spec.domain that is not text. Set spec.domain to one domain slug, such as undercurrent.`,
    );
  }
  return value;
}

export class ServiceRecordRequestReader implements RequestReader {
  constructor(
    private readonly products: readonly ProductDeclaration[],
    private readonly files: ServiceFiles,
  ) {}

  async read(name: string): Promise<AttachmentRequest[]> {
    const path = `infra/services/${name}.yaml`;
    const text = await this.files.read(path);
    if (text === undefined) {
      throw new Error(
        `No service record at ${path}. Write the record at that path, or check the name you passed to read.`,
      );
    }
    const record = parseRecord(text, path);
    const member = fieldOf(fieldOf(record, "metadata"), "name");
    if (typeof member !== "string") {
      throw new Error(
        `The service record at ${path} has no metadata.name. Set metadata.name to the service name.`,
      );
    }
    const environments = fieldOf(fieldOf(record, "spec"), "environments") ?? [];
    if (!isNameList(environments)) {
      throw new Error(
        `spec.environments in ${path} must be a list of environment names, such as ["nonprod", "prod"].`,
      );
    }
    const domain = domainOf(fieldOf(fieldOf(record, "spec"), "domain"), path);
    const hasFlags = await this.files.hasFlagsFile(name);
    const requests: AttachmentRequest[] = [];
    for (const declaration of this.products) {
      if (!acceptsKind(declaration, "service")) {
        continue;
      }
      if (declaration.product === FLAGS_PRODUCT && !hasFlags) {
        continue;
      }
      for (const environment of environments) {
        requests.push({
          member,
          memberKind: "service",
          environment,
          product: declaration.product,
          ...(domain === undefined ? {} : { domain }),
        });
      }
    }
    return requests;
  }
}
