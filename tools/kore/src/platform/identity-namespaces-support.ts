import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  enabledComponents,
  featureEnabled,
  parseRecord,
  recordFolderFiles,
  serviceRecordFiles,
  serviceRegistrationsDirectory,
  suborgTenancyFlag,
  type Repository,
} from "../config/index.js";

export interface FixedNamespace {
  namespace: string;
  source: string;
}

export type NamespaceOrigin = "catalog" | "reference" | "golden-path";

export interface DeclaredNamespace {
  application: string;
  namespace: string;
  origin: NamespaceOrigin;
  source: string;
}

export interface GoldenPathRecord {
  name: string;
  environments?: unknown;
}

export interface LeftOutRecord {
  name: string;
  reason: string;
}

export interface NamespaceDeclarations {
  declared: DeclaredNamespace[];
  undeclared: string[];
  leftOut: LeftOutRecord[];
  failures: string[];
}

export const notCheckedYet: {
  title: string;
  records: readonly string[];
  links: readonly string[];
} = {
  title: "not checked yet",
  records: ["golden-path-example", "delivery-probe"],
  links: [
    "https://github.com/corekraft/kore/issues/9416",
    "https://github.com/corekraft/kore/issues/9417",
  ],
};

const undercurrentService = "undercurrent";
const undercurrentFlag = "undercurrent-delivery";
const flagServiceRecord = "flag-service";
const flagServiceFlag = "flag-service";

const goldenSource = (application: string): string =>
  `the golden path delivery of ${application}, from its record in infra/services`;

async function serviceRecordFolderFiles(
  root: string,
  folder: string,
): Promise<string[]> {
  try {
    return await recordFolderFiles(root, folder);
  } catch (error) {
    if (
      folder !== serviceRegistrationsDirectory &&
      (error as NodeJS.ErrnoException).code === "ENOENT"
    ) {
      return [];
    }
    throw error;
  }
}

export async function readServiceRecords(
  root: string,
  environment: string,
): Promise<GoldenPathRecord[]> {
  const records: GoldenPathRecord[] = [];
  for (const relative of await serviceRecordFiles(
    (folder) => serviceRecordFolderFiles(root, folder),
    environment,
  )) {
    const manifest = (await parseRecord(
      relative,
      await readFile(join(root, relative), "utf8"),
    )) as {
      metadata?: { name?: unknown };
      spec?: { environments?: unknown };
    } | null;
    const name = manifest?.metadata?.name;
    if (typeof name !== "string") {
      throw new Error(
        `${relative} needs metadata.name, the name the golden path gives its namespace. Write metadata.name, then run the test again.`,
      );
    }
    records.push({ name, environments: manifest?.spec?.environments });
  }
  return records;
}

export type ImageInventoryMode = "audit" | "enforce";

export function imageInventoryModeOf(
  environment: Repository["environment"],
): ImageInventoryMode {
  return environment.imageInventory ?? "audit";
}

export function imageInventoryReading(
  environment: Repository["environment"],
): string {
  const mode = imageInventoryModeOf(environment);
  return environment.imageInventory === undefined
    ? `imageInventory of ${environment.name} is unset, so it reads as ${mode}`
    : `imageInventory of ${environment.name} reads as ${mode}`;
}

export type AdmissionCheck =
  { required: true } | { required: false; note: string };

export function admissionCheckOf(
  declared: DeclaredNamespace,
  environment: Repository["environment"],
): AdmissionCheck {
  if (declared.origin !== "catalog") {
    return { required: true };
  }
  const mode = imageInventoryModeOf(environment);
  const exempt = Object.hasOwn(
    environment.enrollmentExemptions ?? {},
    declared.namespace,
  );
  if (mode === "enforce" && !exempt) {
    return { required: true };
  }
  const reason = exempt
    ? `imageInventory is ${mode} and enrollmentExemptions lists the namespace`
    : `imageInventory is ${mode}`;
  return {
    required: false,
    note: `${declared.namespace} is not checked for the image admission label, because ${reason}`,
  };
}

export async function readApplications(root: string): Promise<string[]> {
  return (await readdir(join(root, "apps"), { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
}

function leftOutReason(
  record: GoldenPathRecord,
  environment: Repository["environment"],
  excludedServices: readonly string[],
): string | undefined {
  if (excludedServices.includes(record.name)) {
    return `app-env-record-filter leaves it out of ${environment.name}`;
  }
  if (
    record.name === undercurrentService &&
    !featureEnabled(environment, undercurrentFlag)
  ) {
    return `${undercurrentFlag} is off`;
  }
  if (
    record.name === flagServiceRecord &&
    !featureEnabled(environment, flagServiceFlag)
  ) {
    return `${flagServiceFlag} is off`;
  }
  return undefined;
}

export function declaredApplicationNamespaces(
  repository: Pick<Repository, "catalog" | "environment">,
  applications: readonly string[],
  fixed: Readonly<Record<string, FixedNamespace>>,
  records: readonly GoldenPathRecord[],
  excludedServices: readonly string[] = [],
): NamespaceDeclarations {
  const { environment } = repository;
  const declared: DeclaredNamespace[] = [];
  const undeclared: string[] = [];
  const failures: string[] = [];
  const components = enabledComponents(repository);
  const leftOut: LeftOutRecord[] = [];
  const delivered: string[] = [];
  for (const record of records) {
    const reason = leftOutReason(record, environment, excludedServices);
    if (reason === undefined) {
      delivered.push(record.name);
    } else {
      leftOut.push({ name: record.name, reason });
    }
  }
  for (const application of applications) {
    const found = declarationsOf(
      repository,
      application,
      fixed,
      components,
      delivered,
    );
    if (found.length === 0) {
      undeclared.push(application);
    }
    declared.push(...found);
  }
  if (declared.length === 0) {
    failures.push(
      `No application namespace is declared in environment ${environment.name}. Enable an app whose component or delivery record names a namespace, or add the component to infra/catalog/components.yaml.`,
    );
  }
  for (const name of delivered) {
    if (!applications.includes(name) && !notCheckedYet.records.includes(name)) {
      failures.push(
        `${name} is delivered to ${environment.name}, but it has no folder under apps/ and is not in the list "${notCheckedYet.title}" in tools/kore/src/platform/identity-namespaces-support.ts. Add its folder under apps/, or add it to that list with its ticket.`,
      );
    }
  }
  return { declared, undeclared, leftOut, failures };
}

function declarationsOf(
  repository: Pick<Repository, "environment">,
  application: string,
  fixed: Readonly<Record<string, FixedNamespace>>,
  components: ReturnType<typeof enabledComponents>,
  delivered: readonly string[],
): DeclaredNamespace[] {
  const fixedNamespace = fixed[application];
  if (fixedNamespace) {
    return [{ application, origin: "reference", ...fixedNamespace }];
  }
  const found: DeclaredNamespace[] = components
    .filter((component) => component.chart?.startsWith(`apps/${application}/`))
    .map((component) => ({
      application,
      namespace: component.namespace,
      origin: "catalog",
      source: `component ${component.name} in infra/catalog/components.yaml`,
    }));
  if (!delivered.includes(application)) {
    return found;
  }
  if (featureEnabled(repository.environment, suborgTenancyFlag)) {
    throw new Error(
      `suborg-tenancy is on in environment ${repository.environment.name}, so the golden path names the namespace of ${application} by its organization. Teach this check to read the organization name of each Service record, as the golden-path delivery chart does.`,
    );
  }
  return [
    ...found,
    {
      application,
      namespace: `${application}--${repository.environment.name}`,
      origin: "golden-path",
      source: goldenSource(application),
    },
  ];
}
