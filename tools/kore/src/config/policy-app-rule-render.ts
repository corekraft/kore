import {
  appRuleRequestErrors,
  type AppRuleRequest,
  type AppRuleRequestContext,
} from "./policy-app-rule.js";

export interface KoreAppRequiredLabelsConstraint {
  apiVersion: "constraints.gatekeeper.sh/v1beta1";
  kind: "KoreAppRequiredLabels";
  metadata: { name: string };
  spec: {
    enforcementAction: "dryrun";
    match: {
      namespaces: string[];
      kinds: { apiGroups: string[]; kinds: string[] }[];
    };
    parameters: { labels: string[] };
  };
}

export interface AppRuleRender {
  errors: string[];
  constraints: KoreAppRequiredLabelsConstraint[];
}

const labelFamily = "app-required-labels";
const appPrefix = "app-";
const workloadKinds = [
  { apiGroups: ["apps"], kinds: ["Deployment", "StatefulSet"] },
];

const notAnObject =
  "The app rule request must be an object with requester, sender, families and enforcement. Write it as one object with those four fields.";

const labelsNotList =
  "labels must be a list of 1 to 5 label keys. Set parameters.labels to that list.";

const noNamespace = (app: string): string =>
  `app ${app} owns no namespace, so a rule would reach every namespace. Give app ${app} a namespace before its rule is rendered.`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStringList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

function isAppRuleRequest(input: unknown): input is AppRuleRequest {
  return (
    isRecord(input) &&
    typeof input.requester === "string" &&
    typeof input.sender === "string" &&
    isStringList(input.families) &&
    (input.parameters === undefined || isRecord(input.parameters))
  );
}

function labelConstraint(
  app: string,
  namespaces: readonly string[],
  labels: string[],
): KoreAppRequiredLabelsConstraint {
  return {
    apiVersion: "constraints.gatekeeper.sh/v1beta1",
    kind: "KoreAppRequiredLabels",
    metadata: { name: `apprule-${app}-${labelFamily}` },
    spec: {
      enforcementAction: "dryrun",
      match: { namespaces: [...namespaces], kinds: workloadKinds },
      parameters: { labels: [...labels] },
    },
  };
}

export async function renderAppRule(
  input: unknown,
  context: AppRuleRequestContext,
): Promise<AppRuleRender> {
  const errors = await appRuleRequestErrors(input, context);
  if (errors.length > 0) {
    return { errors, constraints: [] };
  }
  if (!isAppRuleRequest(input)) {
    return { errors: [notAnObject], constraints: [] };
  }
  if (!input.families.includes(labelFamily)) {
    return { errors: [], constraints: [] };
  }
  const labels = input.parameters?.labels;
  if (!isStringList(labels)) {
    return { errors: [labelsNotList], constraints: [] };
  }
  const app = input.requester.slice(appPrefix.length);
  const namespaces = await context.appNamespaces(app);
  if (namespaces.length === 0) {
    return { errors: [noNamespace(app)], constraints: [] };
  }
  return {
    errors: [],
    constraints: [labelConstraint(app, namespaces, labels)],
  };
}
