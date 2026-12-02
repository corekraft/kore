import { GuardrailError, type Inventory, type Mode } from "./inventory.js";

export interface DenyRule {
  rule: string;
  mode: Mode;
  patterns: readonly string[];
}

export function denyRules(inventory: Inventory): DenyRule[] {
  return inventory.guardrails.flatMap((g) =>
    g.deny === undefined
      ? []
      : [{ rule: g.rule, mode: g.mode, patterns: g.deny }],
  );
}

export function denyList(inventory: Inventory): string[] {
  return denyRules(inventory)
    .filter((r) => r.mode === "enforce")
    .flatMap((r) => [...r.patterns]);
}

type Item = { literal: string } | { crossesSlash: boolean };

function items(pattern: string, path: boolean): Item[] {
  const found: Item[] = [];
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern.charAt(i);
    if (char !== "*") {
      found.push({ literal: char });
    } else if (path && pattern.charAt(i + 1) === "*") {
      found.push({ crossesSlash: true });
      i++;
    } else {
      found.push({ crossesSlash: !path });
    }
  }
  return found;
}

function matches(pattern: Item[], text: string): boolean {
  let row = Array.from({ length: text.length + 1 }, (_, j) => j === 0);
  for (const item of pattern) {
    const next = Array.from({ length: text.length + 1 }, () => false);
    for (let j = 0; j <= text.length; j++) {
      next[j] =
        "literal" in item
          ? j > 0 && row[j - 1] === true && text[j - 1] === item.literal
          : row[j] === true ||
            (j > 0 &&
              next[j - 1] === true &&
              (item.crossesSlash || text[j - 1] !== "/"));
    }
    row = next;
  }
  return row[text.length] === true;
}

function bashMatches(body: string, command: string): boolean {
  if (!body.endsWith(":*")) {
    return matches(items(body, false), command);
  }
  const prefix = body.slice(0, -2);
  return (
    matches(items(prefix, false), command) ||
    matches(items(`${prefix} *`, false), command)
  );
}

export function denyMatches(
  pattern: string,
  tool: string,
  subject: string,
): boolean {
  const open = pattern.indexOf("(");
  if (open < 0 || pattern.slice(0, open) !== tool || !pattern.endsWith(")")) {
    return false;
  }
  const body = pattern.slice(open + 1, -1);
  return tool === "Bash"
    ? bashMatches(body, subject)
    : matches(items(body.replace(/^\.\//, ""), true), subject);
}

function parseSettings(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new GuardrailError(
      ".claude/settings.json is not JSON. Restore it from git, then rerun.",
    );
  }
}

export function settingsDeny(settingsText: string): string[] {
  const permissions = (
    parseSettings(settingsText) as { permissions?: { deny?: unknown } }
  ).permissions;
  return Array.isArray(permissions?.deny) ? (permissions.deny as string[]) : [];
}

export function denyDrift(
  inventory: Inventory,
  settingsText: string,
): string[] {
  const actual = settingsDeny(settingsText);
  const expected = denyList(inventory);
  const problems = [
    ...expected
      .filter((p) => !actual.includes(p))
      .map((p) => `${p} is missing from the settings deny list`),
    ...actual
      .filter((p) => !expected.includes(p))
      .map(
        (p) =>
          `${p} is in the settings deny list but not generated from an enforced inventory rule`,
      ),
  ];
  if (problems.length === 0 && actual.join("\n") !== expected.join("\n")) {
    problems.push("the settings deny list is in a different order");
  }
  return problems;
}

export function settingsWithDeny(settingsText: string, deny: string[]): string {
  const settings = parseSettings(settingsText) as {
    permissions?: Record<string, unknown>;
  };
  settings.permissions = { ...settings.permissions, deny };
  return `${JSON.stringify(settings, null, 2)}\n`;
}
