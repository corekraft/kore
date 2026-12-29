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
    const named = constraint.spec?.match?.namespaces ?? [];
    return [
      {
        file,
        rule: `${constraint.kind ?? "(unkinded)"} ${constraint.metadata?.name ?? "(unnamed)"}`,
        namespaces: named.length > 0 ? named : undefined,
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
            rule.namespaces.some((pattern) =>
              namespaceMatches(pattern, namespace),
            )) &&
          !rule.excludedNamespaces.some((pattern) =>
            namespaceMatches(pattern, namespace),
          ),
      )
      .map((namespace) => ({
        file: rule.file,
        rule: rule.rule,
        namespace,
      })),
  );
}

function namespaceMatches(pattern: string, namespace: string): boolean {
  const parts = pattern.split("*");
  if (parts.length === 1) {
    return pattern === namespace;
  }
  const [first = "", ...middle] = parts;
  const last = middle.pop() ?? "";
  if (
    !namespace.startsWith(first) ||
    !namespace.endsWith(last) ||
    namespace.length < first.length + last.length
  ) {
    return false;
  }
  const end = namespace.length - last.length;
  let position = first.length;
  for (const part of middle) {
    const found = namespace.indexOf(part, position);
    if (found === -1 || found + part.length > end) {
      return false;
    }
    position = found + part.length;
  }
  return true;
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
