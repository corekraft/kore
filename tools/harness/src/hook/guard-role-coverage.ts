export interface RoleCoverage {
  missing: string[];
  extra: string[];
}

export function roleCoverage(
  registry: readonly string[],
  specRoles: readonly string[],
): RoleCoverage {
  const registered = new Set(registry);
  const named = new Set(specRoles);
  return {
    missing: [...registered].filter((role) => !named.has(role)).sort(),
    extra: [...named].filter((role) => !registered.has(role)).sort(),
  };
}
