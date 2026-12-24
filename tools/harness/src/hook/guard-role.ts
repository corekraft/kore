import { isAbsolute } from "node:path";
import {
  checkDelivery,
  directFolders,
  reachableFolders,
} from "./guard-role-delivery.js";
import { heavyRunTail, joinWords } from "../heavy/index.js";
import { heavyScanSegments } from "./guard-heavy-form.js";
import {
  AUDIT_ROLES,
  DELIVERY_ROLES,
  READ_ONLY_ROLES,
  REPORTING_ROLES,
} from "./guard-roles.js";
import { checkProtected } from "./guard-role-protected.js";
import { block, type Finding, warn, weigh } from "./guard-verdict.js";

const READ_ONLY_ROLE_SET = new Set<string>(READ_ONLY_ROLES);

const TOO_MANY_FOLDERS =
  "This command has too many cd commands for the guard to tell which folder a heavy run starts in. " +
  "Instead, run the heavy run in its own command, after one cd to the folder it needs.";

type Place = { root: string; cwd: string };

function delivery(
  role: string,
  tool: string,
  input: Record<string, unknown>,
  place: Place,
): Finding {
  return checkDelivery(
    role,
    REPORTING_ROLES.includes(role),
    tool,
    input,
    place,
  );
}

function boundRole(agentType: unknown): string | undefined {
  if (typeof agentType !== "string") {
    return undefined;
  }
  return DELIVERY_ROLES.has(agentType) || READ_ONLY_ROLE_SET.has(agentType)
    ? agentType
    : undefined;
}

function boundFinding(
  role: string,
  tool: string,
  input: Record<string, unknown>,
  place: Place,
  helpExempt: boolean,
): Finding {
  const protectedFinding = checkProtected(
    role,
    tool,
    input,
    place.root,
    helpExempt,
  );
  if (protectedFinding !== null) {
    return protectedFinding;
  }
  if (DELIVERY_ROLES.has(role)) {
    return delivery(role, tool, input, place);
  }
  return null;
}

function audited(role: string, finding: Finding): Finding {
  return finding !== null && finding.action === "block" && AUDIT_ROLES.has(role)
    ? { ...finding, action: "warn" }
    : finding;
}

function auditedFindings(
  role: string,
  tool: string,
  input: Record<string, unknown>,
  place: Place,
  helpExempt: boolean,
): Finding {
  const findings: Finding[] = [
    checkProtected(role, tool, input, place.root, helpExempt),
    DELIVERY_ROLES.has(role) ? delivery(role, tool, input, place) : null,
  ].map((finding) => audited(role, finding));
  const verdict = weigh(findings);
  return verdict.action === "allow" ? null : verdict;
}

function ownFinding(
  role: string,
  tool: string,
  input: Record<string, unknown>,
  place: Place,
  helpExempt: boolean,
): Finding {
  return AUDIT_ROLES.has(role)
    ? auditedFindings(role, tool, input, place, helpExempt)
    : boundFinding(role, tool, input, place, helpExempt);
}

function extraFolderOnly(finding: Finding): Finding {
  return finding?.action === "block"
    ? warn(
        "heavy-run",
        `${finding.message} Only a folder that a cd joined with ; or | reaches refuses it, so it is a warning in audit.`,
      )
    : finding;
}

function heavyFinding(
  role: string,
  tool: string,
  input: Record<string, unknown>,
  place: Place,
): Finding {
  if (tool !== "Bash" || typeof input["command"] !== "string") {
    return null;
  }
  const segments = heavyScanSegments(input["command"]);
  const tails = segments.map((segment) => heavyRunTail(segment.words));
  if (tails.every((tail) => tail === undefined)) {
    return null;
  }
  const start = isAbsolute(place.cwd) ? place.cwd : place.root;
  const folders = reachableFolders(start, segments);
  if (folders === undefined) {
    return block("heavy-run-form", TOO_MANY_FOLDERS);
  }
  const direct = directFolders(start, segments);
  const found = tails.flatMap((tail, at) =>
    tail === undefined
      ? []
      : (folders[at] ?? []).map((cwd) => {
          const finding = roleFinding(
            role,
            "Bash",
            { command: joinWords(tail) },
            { root: place.root, cwd },
            false,
          );
          return cwd === direct[at] ? finding : extraFolderOnly(finding);
        }),
  );
  const verdict = weigh(found);
  return verdict.action === "allow" ? null : verdict;
}

function roleFinding(
  role: string,
  tool: string,
  input: Record<string, unknown>,
  place: Place,
  helpExempt: boolean,
): Finding {
  const own = ownFinding(role, tool, input, place, helpExempt);
  if (own !== null && own.action === "block") {
    return own;
  }
  const verdict = weigh([own, heavyFinding(role, tool, input, place)]);
  return verdict.action === "allow" ? null : verdict;
}

export function checkRole(
  agentType: unknown,
  tool: string,
  input: Record<string, unknown>,
  root: string,
  {
    cwd = root,
    helpExempt = false,
  }: { cwd?: string; helpExempt?: boolean } = {},
): Finding {
  const role = boundRole(agentType);
  return role === undefined
    ? null
    : roleFinding(role, tool, input, { root, cwd }, helpExempt);
}
