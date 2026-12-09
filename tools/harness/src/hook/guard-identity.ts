import { CommandError, type CliDeps } from "../runtime/index.js";
import {
  recordsOfTerminal,
  sessionNameError,
  SessionRegistry,
  terminalsFor,
  type TerminalRecords,
  type UnreadableRecord,
} from "../session/index.js";
import type { Terminals } from "../terminal/index.js";

export interface SessionIdentity {
  name: string;
  role: string;
  idea?: string;
  checked: boolean;
}

export function hcTerminalId(deps: CliDeps): string | undefined {
  const id = deps.env["HC_TERMINAL_ID"];
  return id === undefined || id === "" ? undefined : id;
}

interface Resolved {
  identity?: SessionIdentity;
  notice?: string;
}

const resolutions = new WeakMap<CliDeps, Promise<Resolved>>();

function resolutionOf(deps: CliDeps, terminals: Terminals): Promise<Resolved> {
  let found = resolutions.get(deps);
  if (found === undefined) {
    found = resolve(deps, terminals);
    resolutions.set(deps, found);
  }
  return found;
}

export function sessionIdentity(
  deps: CliDeps,
  terminals: Terminals = terminalsFor(deps),
): Promise<SessionIdentity | undefined> {
  return resolutionOf(deps, terminals).then((found) => found.identity);
}

export function sessionNotice(
  deps: CliDeps,
  terminals: Terminals = terminalsFor(deps),
): Promise<string | undefined> {
  return resolutionOf(deps, terminals).then((found) => found.notice);
}

async function resolve(deps: CliDeps, terminals: Terminals): Promise<Resolved> {
  const id = hcTerminalId(deps);
  if (id === undefined) {
    return {};
  }
  const live = await terminals.get(id);
  const unreachable = "error" in live && live.error.kind === "unavailable";
  const name = "error" in live ? undefined : live.name;
  if (!unreachable && !isSessionName(name)) {
    return {};
  }
  let found: TerminalRecords;
  try {
    const registry = await SessionRegistry.open(deps);
    found = await recordsOfTerminal(registry, id, name);
  } catch (error) {
    if (error instanceof CommandError) {
      return {};
    }
    throw error;
  }
  const { record } = found;
  if (record === undefined) {
    const [own] = found.unreadable;
    return own === undefined ? {} : { notice: unreadableNotice(own, id) };
  }
  const identity = {
    name: record.name,
    role: record.role,
    ...(record.idea === undefined ? {} : { idea: record.idea }),
  };
  if (unreachable) {
    return { identity: { ...identity, checked: false } };
  }
  return name === record.name
    ? { identity: { ...identity, checked: true } }
    : {};
}

function isSessionName(name: string | undefined): boolean {
  return name !== undefined && sessionNameError(name) === undefined;
}

function unreadableNotice(record: UnreadableRecord, id: string): string {
  return `[guard] The session record ${record.file} for hc terminal ${id} cannot be read (${record.reason}), so the guard keeps the role from the call's payload. Fix it: remove that file, or spawn the session again with \`harness session spawn\`.`;
}
