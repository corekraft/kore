interface SkillArea {
  skill: string;
  paths: readonly string[];
  pattern?: RegExp;
}

const AREAS: readonly SkillArea[] = [
  { skill: "add-command", paths: ["tools/kore/src/cli/"] },
  { skill: "add-policy", paths: ["infra/policies/"] },
  {
    skill: "pin-upgrade",
    paths: [
      ".mise.toml",
      "infra/catalog/versions.yaml",
      "infra/catalog/components.yaml",
      "infra/charts/",
    ],
  },
  {
    skill: "write-adr",
    paths: ["docs/decisions/"],
    pattern: /^docs\/domains\/[a-z0-9-]+\/decisions\//,
  },
];

function covers(area: SkillArea, path: string): boolean {
  return (
    area.paths.some((entry) =>
      entry.endsWith("/") ? path.startsWith(entry) : path === entry,
    ) ||
    (area.pattern?.test(path) ?? false)
  );
}

export function skillsForPaths(paths: readonly string[]): string[] {
  return AREAS.filter((area) => paths.some((path) => covers(area, path))).map(
    (area) => area.skill,
  );
}

export function extractPaths(text: string): string[] {
  return (text.match(/[\w.][\w./-]*/g) ?? [])
    .map((word) => word.replace(/[.]+$/, ""))
    .filter((word) => word.includes("/") || word.startsWith("."));
}
