import { join } from "node:path";
import {
  DEFAULT_LEDGER,
  Ledger,
  type Kind,
  isName,
  type LedgerEvent,
} from "../ledger/index.js";
import { mainRoot, type CliDeps } from "../runtime/index.js";
import { ghCallFields } from "./github-calls.js";
import { hcTerminalId, sessionIdentity } from "./guard-identity.js";

export interface EventCall {
  tool_name?: unknown;
  tool_input?: unknown;
  session_id?: unknown;
}

const ledgerRoots = new WeakMap<CliDeps, Promise<string | undefined>>();

function ledgerRoot(deps: CliDeps): Promise<string | undefined> {
  let root = ledgerRoots.get(deps);
  if (root === undefined) {
    root = mainRoot(deps);
    ledgerRoots.set(deps, root);
  }
  return root;
}

async function holds(ledger: Ledger, kind: Kind, id: string): Promise<boolean> {
  const { events } = await ledger.list({ kind });
  return events.some((e) => e.id === id);
}

async function identityOf(deps: CliDeps): Promise<Partial<LedgerEvent>> {
  if (hcTerminalId(deps) === undefined) {
    return {};
  }
  const identity = await sessionIdentity(deps);
  if (identity?.checked !== true || !isName(identity.name)) {
    return {};
  }
  const idea = identity.idea;
  return {
    agent: identity.name,
    ...(idea !== undefined && isName(idea) ? { idea } : {}),
  };
}

export async function recordEvent(
  deps: CliDeps,
  kind: Kind,
  call: EventCall,
  outcome?: "success" | "failure",
  extra: Partial<LedgerEvent> = {},
): Promise<void> {
  try {
    const session = call.session_id;
    if (typeof session !== "string" || session === "") {
      return;
    }
    const main = await ledgerRoot(deps);
    if (main === undefined) {
      return;
    }
    const event: Partial<LedgerEvent> = {
      source: "claude",
      kind,
      occurredAt: deps.clock.now().toISOString(),
      session,
      ...(await identityOf(deps)),
      ...(kind.startsWith("tool.") && typeof call.tool_name === "string"
        ? { tool: call.tool_name }
        : {}),
      ...(outcome === undefined ? {} : { outcome }),
      ...extra,
    };
    const ledger = new Ledger(
      deps.fs,
      deps.clock,
      deps.ids,
      join(main, DEFAULT_LEDGER),
    );
    if (extra.id !== undefined && (await holds(ledger, kind, extra.id))) {
      return;
    }
    await ledger.record(event);
    if (kind === "tool.end") {
      const { tool: _tool, outcome: _outcome, ...shared } = event;
      for (const fields of ghCallFields(call, deps.env)) {
        await ledger.record({ ...shared, kind: "github.call", ...fields });
      }
    }
  } catch {}
}
