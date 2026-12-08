const FEATURE_READ =
  /index\s+[^"\n]*features[^"\n]*"([a-z0-9][a-z0-9-]*)"|\.Values\.features\.([a-z0-9][a-z0-9-]*)/gu;

export function gatingFlagsIn(templates: string): string[] {
  const flags = new Set<string>();
  for (const [, quoted, dotted] of templates.matchAll(FEATURE_READ)) {
    const flag = quoted ?? dotted;
    if (flag !== undefined) {
      flags.add(flag);
    }
  }
  return [...flags].sort();
}

export function featureSetArgs(
  features: Readonly<Record<string, boolean>>,
  on: readonly string[] = [],
): string[] {
  const merged = {
    ...features,
    ...Object.fromEntries(on.map((flag) => [flag, true])),
  };
  return Object.entries(merged)
    .sort(([a], [b]) => a.localeCompare(b))
    .flatMap(([flag, value]) => ["--set", `features.${flag}=${value}`]);
}

export interface RenderLines {
  readonly baseFirst: readonly string[];
  readonly baseSecond: readonly string[];
  readonly base: readonly string[];
  readonly head: readonly string[];
}

export function identicalModuloBaseNoise({
  baseFirst,
  baseSecond,
  base,
  head,
}: RenderLines): boolean {
  if (
    baseFirst.length !== baseSecond.length ||
    base.length !== baseFirst.length ||
    head.length !== base.length
  ) {
    return false;
  }
  return base.every(
    (line, index) =>
      baseFirst[index] !== baseSecond[index] || line === head[index],
  );
}
