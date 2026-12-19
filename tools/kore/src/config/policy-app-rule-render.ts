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

const noNamespace = (app: string): string =>
  `app ${app} owns no namespace, so a rule would reach every namespace. Give app ${app} a namespace before its rule is rendered.`;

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
  const request = input as AppRuleRequest;
  if (!request.families.includes(labelFamily)) {
    return { errors: [], constraints: [] };
  }
  const app = request.requester.slice(appPrefix.length);
  const namespaces = await context.appNamespaces(app);
  if (namespaces.length === 0) {
    return { errors: [noNamespace(app)], constraints: [] };
  }
  const labels = request.parameters?.labels as string[];
  return {
    errors: [],
    constraints: [labelConstraint(app, namespaces, labels)],
  };
}
