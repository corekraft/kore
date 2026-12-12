import { fitted } from "./audit-text.js";
import { COMPONENT_RULE, type ComponentGate } from "./component-reach.js";
import type { Hints } from "./hints.js";

export interface ComponentAudit {
  file: string;
  detail: string;
  rule: string;
  gate: string;
  flags: string;
}

const isComponentGate = (value: unknown): value is ComponentGate =>
  typeof value === "object" &&
  value !== null &&
  "file" in value &&
  "component" in value &&
  "flag" in value;

export const componentGatesOf = (hints: Hints): ComponentGate[] => {
  const gates = hints["componentGates"];
  return Array.isArray(gates) && gates.every(isComponentGate) ? gates : [];
};

function componentAuditOf(gates: readonly ComponentGate[]): ComponentAudit {
  return {
    file: gates.map((g) => g.file).join(", "),
    rule: COMPONENT_RULE,
    gate: fitted(
      gates.map((g) => g.component),
      ", ",
    ),
    flags: fitted([...new Set(gates.map((g) => g.flag))].sort(), ", "),
    detail: `${gates.map((g) => `${g.file} is reached only through ${g.component}, whose flag ${g.flag} is off in every overlay`).join("; ")}; reported, not sent back`,
  };
}

export function componentReportOf(
  mismatched: boolean,
  gates: readonly ComponentGate[],
): { componentAudit?: ComponentAudit } {
  return mismatched && gates.length > 0
    ? { componentAudit: componentAuditOf(gates) }
    : {};
}
