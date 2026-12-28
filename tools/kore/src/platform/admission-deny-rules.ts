import { parseAllDocuments } from "yaml";

export interface DenyRule {
  file: string;
  rule: string;
  namespaces: string[] | undefined;
  excludedNamespaces: string[];
}

export interface DenyRuleCoverage {
  file: string;
  rule: string;
  namespace: string;
}

interface ConstraintDocument {
  apiVersion?: string;
  kind?: string;
  metadata?: { name?: string };
  spec?: {
    enforcementAction?: string;
    match?: { namespaces?: string[]; excludedNamespaces?: string[] };
  };
}

const constraintGroup = "constraints.gatekeeper.sh/";

export function denyRules(file: string, text: string): DenyRule[] {
  return parseAllDocuments(text).flatMap((document) => {
    const [error] = document.errors;
    if (error) {
      throw new Error(
        `${file} is not valid YAML: ${error.message}. Fix the syntax in that file, then rerun the command.`,
      );
    }
    const constraint = document.toJS() as ConstraintDocument | null;
    if (!constraint?.apiVersion?.startsWith(constraintGroup)) {
      return [];
    }
    if ((constraint.spec?.enforcementAction ?? "deny") !== "deny") {
      return [];
    }
    return [
      {
        file,
        rule: `${constraint.kind ?? "(unkinded)"} ${constraint.metadata?.name ?? "(unnamed)"}`,
        namespaces: constraint.spec?.match?.namespaces,
        excludedNamespaces: constraint.spec?.match?.excludedNamespaces ?? [],
      },
    ];
  });
}

export function denyRuleCoverage(
  rules: readonly DenyRule[],
  exemptNamespaces: readonly string[],
): DenyRuleCoverage[] {
  return rules.flatMap((rule) =>
    exemptNamespaces
      .filter(
        (namespace) =>
          (rule.namespaces === undefined ||
            rule.namespaces.includes(namespace)) &&
          !rule.excludedNamespaces.includes(namespace),
      )
      .map((namespace) => ({
        file: rule.file,
        rule: rule.rule,
        namespace,
      })),
  );
}

export function denyCoverageErrors(
  coverages: readonly DenyRuleCoverage[],
  valuesFile: string,
): string[] {
  return coverages.map(
    ({ file, rule, namespace }) =>
      `${rule} in ${file} sets enforcementAction deny and covers ${namespace}, which ${valuesFile} exempts from the Gatekeeper webhook, so the webhook never runs ${rule} there. Set enforcementAction to dryrun, exclude ${namespace} from its match, or remove ${namespace} from ${valuesFile}.`,
  );
}
