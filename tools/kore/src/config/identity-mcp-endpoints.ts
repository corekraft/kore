import {
  type AccessEntry,
  type AccessManifest,
  type Reach,
  parseAccess,
  reachOf,
} from "./identity-access.js";

export interface AgentComponent {
  name: string;
  reach: Reach;
}

export interface AgentComponents {
  components: AgentComponent[];
  errors: string[];
}

export function mcpAgentComponents(manifest: AccessManifest): AgentComponents {
  const errors: string[] = [];
  const components: AgentComponent[] = [];
  const sorted = Object.entries(manifest.spec.components).sort(([a], [b]) =>
    compareNames(a, b),
  );
  for (const [name, component] of sorted) {
    const { entries, errors: componentErrors } = parseAccess(component.access);
    errors.push(
      ...componentErrors.map(
        (error) => `spec.components.${name}.access: ${error}`,
      ),
    );
    const agentEntries = entries.filter(isAgentEntry);
    if (agentEntries.length > 0) {
      components.push({ name, reach: reachOf(agentEntries) });
    }
  }
  return { components, errors };
}

function isAgentEntry(entry: AccessEntry): boolean {
  return entry.caller === "agent";
}

function compareNames(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a < b ? -1 : 1;
}
