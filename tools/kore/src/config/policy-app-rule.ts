import type { ServiceRecord } from "./service-registrations.js";

export interface AppRuleRequest {
  requester: string;
  sender: string;
  families: string[];
  enforcement: "dryrun";
  match?: Record<string, unknown>;
  parameters?: Record<string, unknown>;
}

export interface AppRuleRequestContext {
  serviceRecords: () => Promise<readonly ServiceRecord[]>;
  appNamespaces: (service: string) => Promise<readonly string[]>;
  shippedFamilies: readonly string[];
}

const slugPrefix = "app-";
const dryrunAction = "dryrun";
const labelFamily = "app-required-labels";
const namespaceFields = ["namespace", "namespaces"];
const senderPattern = /^sender: ([a-z0-9-]+) ([a-z0-9-]+)/;
const reservedLabelPrefixes = [
  "platform.kore.dev/",
  "kore.dev/",
  "istio.io/",
  "gateway.networking.k8s.io/",
];
const reservedLabelDomains = [".kubernetes.io", ".k8s.io"];
const refusedLabelKeys = ["control-plane"];
const minLabelKeys = 1;
const maxLabelKeys = 5;

const notAnObject =
  "The app rule request must be an object with requester, sender, families and enforcement. Write it as one object with those four fields.";

const namespaceRefusal = (field: string): string =>
  `The app rule request names a namespace in ${field}. Remove ${field} and name the namespace in match.namespaces instead. Admission policy checks match.namespaces against the namespaces of the app.`;

const requesterMissing =
  "requester is missing or not text. Write requester as app- and the Service name, such as app-undercurrent.";

const requesterUnknown = (requester: string): string =>
  `requester ${requester} names no Service record. Write requester as app- and the Service name, such as app-undercurrent, or add the Service record for it under infra/services.`;

const senderShape =
  "sender must start with sender: <app> <lane role>, such as sender: undercurrent dangerous-parts-lead (gh issue create). Set sender to that line.";

const senderMismatch = (senderApp: string, app: string): string =>
  `sender names app ${senderApp}, but requester names app ${app}. Set sender to sender: ${app} <lane role> (<command>), with the role of the lane that files the request.`;

const familiesNotList =
  "families must be a list of family names. Set families to the names of shipped families.";

const familiesEmpty =
  "families is empty, so Admission policy refuses every request. Name a family that Admission policy ships in families.";

const familyUnshipped = (family: string, shipped: readonly string[]): string =>
  `family ${family} is not shipped by Admission policy, and a request cannot add one. Remove ${family} from families. ${
    shipped.length > 0
      ? `The shipped families are ${shipped.join(", ")}.`
      : "Admission policy ships no family yet, so every family is refused."
  }`;

const labelsNotList =
  "labels must be a list of 1 to 5 label keys. Set parameters.labels to that list.";

const labelCount = (count: number): string =>
  `labels holds ${count} label keys, but app-required-labels takes ${minLabelKeys} to ${maxLabelKeys}. Set labels to between one and five label keys.`;

const labelRefused = (key: string): string =>
  `label key ${key} is refused. Remove ${key} from labels.`;

const labelReserved = (key: string): string =>
  `label key ${key} has a reserved prefix. Admission policy keeps platform.kore.dev/, kore.dev/, istio.io/, gateway.networking.k8s.io/, *.kubernetes.io/ and *.k8s.io/ for itself. Remove ${key} from labels.`;

const enforcementRefusal = (value: unknown): string =>
  `enforcement is ${String(value)}, but a request accepts only dryrun. Set enforcement to dryrun. Only Admission policy moves a rule to deny, through a promotion record.`;

const matchMissing = (app: string): string =>
  `The app rule request has no match, so the rule reaches every namespace. Add match with namespaces that list the namespaces of app ${app}.`;

const matchNotObject = (app: string): string =>
  `match must be an object with a namespaces list. Set match to { namespaces: [...] } with the namespaces of app ${app}.`;

const matchNamespacesNotList = (app: string): string =>
  `match.namespaces must be a list of namespace names. Set match.namespaces to the names of the namespaces of app ${app}.`;

const matchNamespacesEmpty =
  "match.namespaces is empty, so the rule reaches every namespace. List at least one namespace of the app in match.namespaces.";

const matchWildcard = (namespace: string): string =>
  `match.namespaces names ${namespace}, which is a wildcard. Replace ${namespace} with the names of the namespaces of the app, one entry for each.`;

const matchNamespaceOutside = (
  namespace: string,
  app: string,
  owned: readonly string[],
): string =>
  `namespace ${namespace} is not a namespace of app ${app}. Remove ${namespace} from match.namespaces. ${
    owned.length > 0
      ? `The namespaces of ${app} are ${owned.join(", ")}.`
      : `App ${app} has no namespace yet, so every namespace is refused.`
  }`;

const matchSelector = (app: string): string =>
  `match.namespaceSelector cannot be checked against the namespaces of app ${app}. Remove namespaceSelector and list the namespaces of the app in match.namespaces.`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function labelKeyErrors(key: string): string[] {
  if (refusedLabelKeys.includes(key)) {
    return [labelRefused(key)];
  }
  const domain = key.split("/")[0] ?? "";
  const reserved =
    reservedLabelPrefixes.some((prefix) => key.startsWith(prefix)) ||
    reservedLabelDomains.some(
      (suffix) => domain.endsWith(suffix) && domain.length > suffix.length,
    );
  return reserved ? [labelReserved(key)] : [];
}

function labelErrors(labels: unknown): string[] {
  if (!isStringList(labels)) {
    return [labelsNotList];
  }
  if (labels.length < minLabelKeys || labels.length > maxLabelKeys) {
    return [labelCount(labels.length)];
  }
  return labels.flatMap(labelKeyErrors);
}

async function requesterCheck(
  requester: unknown,
  serviceRecords: AppRuleRequestContext["serviceRecords"],
): Promise<{ app?: string; errors: string[] }> {
  if (typeof requester !== "string") {
    return { errors: [requesterMissing] };
  }
  const app = requester.startsWith(slugPrefix)
    ? requester.slice(slugPrefix.length)
    : undefined;
  if (
    app === undefined ||
    !(await serviceRecords()).some((record) => record.name === app)
  ) {
    return { errors: [requesterUnknown(requester)] };
  }
  return { app, errors: [] };
}

function senderErrors(sender: unknown, app: string | undefined): string[] {
  const match = typeof sender === "string" ? senderPattern.exec(sender) : null;
  if (match === null) {
    return [senderShape];
  }
  const senderApp = match[1] ?? "";
  return app !== undefined && senderApp !== app
    ? [senderMismatch(senderApp, app)]
    : [];
}

function familyErrors(families: unknown, shipped: readonly string[]): string[] {
  if (!isStringList(families)) {
    return [familiesNotList];
  }
  if (families.length === 0) {
    return [familiesEmpty];
  }
  return families
    .filter((family) => !shipped.includes(family))
    .map((family) => familyUnshipped(family, shipped));
}

function parameterErrors(families: unknown, parameters: unknown): string[] {
  if (!isStringList(families) || !families.includes(labelFamily)) {
    return [];
  }
  return labelErrors(isRecord(parameters) ? parameters.labels : undefined);
}

async function matchErrors(
  match: unknown,
  app: string | undefined,
  appNamespaces: AppRuleRequestContext["appNamespaces"],
): Promise<string[]> {
  if (app === undefined) {
    return [];
  }
  if (match === undefined) {
    return [matchMissing(app)];
  }
  if (!isRecord(match)) {
    return [matchNotObject(app)];
  }
  if (match.namespaceSelector !== undefined) {
    return [matchSelector(app)];
  }
  const namespaces = match.namespaces;
  if (!isStringList(namespaces)) {
    return [matchNamespacesNotList(app)];
  }
  if (namespaces.length === 0) {
    return [matchNamespacesEmpty];
  }
  const wildcards = namespaces.filter((namespace) => namespace.includes("*"));
  if (wildcards.length > 0) {
    return wildcards.map(matchWildcard);
  }
  const owned = await appNamespaces(app);
  return namespaces
    .filter((namespace) => !owned.includes(namespace))
    .map((namespace) => matchNamespaceOutside(namespace, app, owned));
}

function enforcementErrors(enforcement: unknown): string[] {
  return enforcement === dryrunAction ? [] : [enforcementRefusal(enforcement)];
}

export async function appRuleRequestErrors(
  input: unknown,
  context: AppRuleRequestContext,
): Promise<string[]> {
  if (!isRecord(input)) {
    return [notAnObject];
  }
  const namespaceField = Object.keys(input).find((key) =>
    namespaceFields.includes(key),
  );
  if (namespaceField !== undefined) {
    return [namespaceRefusal(namespaceField)];
  }
  const requester = await requesterCheck(
    input.requester,
    context.serviceRecords,
  );
  return [
    ...requester.errors,
    ...senderErrors(input.sender, requester.app),
    ...familyErrors(input.families, context.shippedFamilies),
    ...parameterErrors(input.families, input.parameters),
    ...enforcementErrors(input.enforcement),
    ...(await matchErrors(input.match, requester.app, context.appNamespaces)),
  ];
}
