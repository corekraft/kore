import {
  enabledComponents,
  featureEnabled,
  suborgTenancyFlag,
  type Repository,
} from "../config/index.js";

export interface FixedNamespace {
  namespace: string;
  source: string;
}

export interface DeclaredNamespace {
  application: string;
  namespace: string;
  source: string;
}

export interface NamespaceDeclarations {
  declared: DeclaredNamespace[];
  undeclared: string[];
  failures: string[];
}

export const goldenPathGates: Readonly<Record<string, string>> = {
  undercurrent: "undercurrent-delivery",
};

export function declaredApplicationNamespaces(
  repository: Pick<Repository, "catalog" | "environment">,
  applications: readonly string[],
  fixed: Readonly<Record<string, FixedNamespace>>,
): NamespaceDeclarations {
  const declared: DeclaredNamespace[] = [];
  const undeclared: string[] = [];
  const components = enabledComponents(repository);
  for (const application of applications) {
    const found = declarationsOf(repository, application, fixed, components);
    if (found.length === 0) {
      undeclared.push(application);
    }
    declared.push(...found);
  }
  const failures =
    declared.length === 0
      ? [
          `No application namespace is declared in environment ${repository.environment.name}. Enable an app whose component or delivery record names a namespace, or add the component to infra/catalog/components.yaml.`,
        ]
      : [];
  return { declared, undeclared, failures };
}

function declarationsOf(
  repository: Pick<Repository, "environment">,
  application: string,
  fixed: Readonly<Record<string, FixedNamespace>>,
  components: ReturnType<typeof enabledComponents>,
): DeclaredNamespace[] {
  const fixedNamespace = fixed[application];
  if (fixedNamespace) {
    return [{ application, ...fixedNamespace }];
  }
  const fromComponents = components
    .filter((component) => component.chart?.startsWith(`apps/${application}/`))
    .map((component) => ({
      application,
      namespace: component.namespace,
      source: `component ${component.name} in infra/catalog/components.yaml`,
    }));
  if (fromComponents.length > 0) {
    return fromComponents;
  }
  const gate = goldenPathGates[application];
  if (gate === undefined || !featureEnabled(repository.environment, gate)) {
    return [];
  }
  if (featureEnabled(repository.environment, suborgTenancyFlag)) {
    throw new Error(
      `suborg-tenancy is on in environment ${repository.environment.name}, so the golden path names the namespace of ${application} by its organization. This check does not read that name yet. Turn suborg-tenancy off for this check, or teach the check the organization name.`,
    );
  }
  return [
    {
      application,
      namespace: `${application}--${repository.environment.name}`,
      source: `the golden path delivery of ${application}, gated by ${gate}`,
    },
  ];
}
