const ACTION =
  /\{\{((?:"(?:\\.|[^"\\])*"|`[^`]*`|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\/|(?!\}\})[^"`'])*)\}\}/gu;
const LITERAL =
  /"(?:\\.|[^"\\])*"|`[^`]*`|'(?:\\.|[^'\\])*'|\/\*[\s\S]*?\*\//gu;
const FEATURE_READ =
  /\$features\s*:=\s*default\s+dict\s+\.Values\.features(?![\w.-])|index\s+(?:\$features|\$?\.Values\.features|\(\s*\.Values\.features\s*\|\s*default\s+dict\s*\))\s+"([a-z0-9][a-z0-9-]*)"|\$?\.Values\.features\.([a-z0-9][a-z0-9-]*)(?![\w-])/gu;
const UNKNOWN_READS = [
  /(?<![\w)\]])\.(?![A-Za-z_])/u,
  /\$(?![\w.])/u,
  /\.Values(?!\.[A-Za-z_])/u,
  /\btpl\b/u,
];

function readsUnknown(action: string): boolean {
  const rest = action.replace(FEATURE_READ, " ");
  const code = rest.replace(LITERAL, " ");
  return (
    rest.includes("features") || UNKNOWN_READS.some((read) => read.test(code))
  );
}

export function gatingFlagsIn(templates: string): string[] | undefined {
  const actions = [...templates.matchAll(ACTION)].map(([, body = ""]) => body);
  if (
    templates.replace(ACTION, "").includes("{{") ||
    actions.some((action) => readsUnknown(action))
  ) {
    return undefined;
  }
  const flags = new Set<string>();
  for (const action of actions) {
    for (const [, quoted, dotted] of action.matchAll(FEATURE_READ)) {
      const flag = quoted ?? dotted;
      if (flag !== undefined) {
        flags.add(flag);
      }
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
