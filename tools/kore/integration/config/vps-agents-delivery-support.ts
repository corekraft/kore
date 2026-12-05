import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { findRoot } from "../../src/config/index.js";

export const role = "infra/hosts/vps/roles/agents";

export async function readRoot(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

const GATE =
  /\{% if agents_delivery_enabled %\}\n([\s\S]*?)(?:\{% else %\}\n([\s\S]*?))?\{% endif %\}\n/g;

export function render(text: string, enabled: boolean): string {
  return text.replace(
    GATE,
    (_block: string, on: string, off: string | undefined) =>
      enabled ? on : (off ?? ""),
  );
}

export const MAIN_TRIAGE = `[Unit]
Description=Run harness triage run on kore-agents
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
TimeoutStartSec=50min
User={{ agents_user }}
WorkingDirectory=/home/{{ agents_user }}/development/corekraft/kore
Environment=HOME=/home/{{ agents_user }}
Environment=PATH=/home/{{ agents_user }}/.local/bin:/home/{{ agents_user }}/.local/share/mise/shims:/usr/local/bin:/usr/bin:/bin
Environment=KORE_ROLE=triage
Environment=KORE_AGENT=triage-timer
ExecStart=/usr/bin/env node skills/bin/harness.mjs triage run
`;

export const MAIN_DECISION = `[Unit]
Description=Run decision answer, decision inbox and decision default on kore-agents
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
TimeoutStartSec=50min
User={{ agents_user }}
WorkingDirectory=/home/{{ agents_user }}/development/corekraft/kore
Environment=HOME=/home/{{ agents_user }}
Environment=KORE_ROLE=decision-schedule
Environment=KORE_AGENT=kore-decision-schedule
Environment=PATH=/home/{{ agents_user }}/.local/bin:/home/{{ agents_user }}/.local/share/mise/shims:/usr/local/bin:/usr/bin:/bin
ExecStart=/usr/bin/env node skills/bin/harness.mjs decision schedule
`;
