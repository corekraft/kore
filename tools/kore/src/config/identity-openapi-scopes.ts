import { mcpToolOf } from "./identity-mcp-tools.js";

const methods = ["get", "put", "post", "delete", "patch"];

export interface OpenApiScopeCheck {
  faults: string[];
}

export function checkOpenApiScopes(
  document: Record<string, unknown>,
): OpenApiScopeCheck {
  const paths = document.paths;
  if (!isRecord(paths)) {
    return { faults: [] };
  }
  const faults: string[] = [];
  for (const [path, pathItem] of Object.entries(paths)) {
    if (!isRecord(pathItem)) {
      continue;
    }
    for (const method of methods) {
      const operation = pathItem[method];
      if (!isRecord(operation)) {
        continue;
      }
      const tool = mcpToolOf({ method, path, operation });
      if ("faults" in tool) {
        faults.push(tool.faults.join(" "));
      }
    }
  }
  return { faults };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
