import { scopePattern } from "./identity-scopes.js";

export interface McpToolInput {
  method: string;
  path: string;
  operation: Record<string, unknown>;
}

export type McpToolResult =
  { name: string; scope: string } | { faults: string[] };

function isName(value: unknown): value is string {
  return typeof value === "string" && value !== "";
}

function isScope(value: unknown): value is string {
  return typeof value === "string" && scopePattern.test(value);
}

export function mcpToolOf({
  method,
  path,
  operation,
}: McpToolInput): McpToolResult {
  const where = `${method.toUpperCase()} ${path}`;
  const name = operation.operationId;
  const scope = operation["x-kore-scope"];
  const faults: string[] = [];
  if (!isName(name)) {
    faults.push(
      `${where} has no operationId, so add an operationId that names the operation, such as "createOrder".`,
    );
  }
  if (scope === undefined) {
    faults.push(
      `${where} has no x-kore-scope, and there is no default scope, so add an x-kore-scope such as "orders:write".`,
    );
  } else if (!isScope(scope)) {
    faults.push(
      `${where} has the x-kore-scope ${JSON.stringify(scope)}, which does not match the scope pattern, so write it in lower case, such as "orders:write".`,
    );
  }
  if (isName(name) && isScope(scope)) {
    return { name, scope };
  }
  return { faults };
}
