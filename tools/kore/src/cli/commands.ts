import {
  backupCommand,
  clusterCommand,
  platformCommand,
  appCommand,
  dataCommand,
  statusCommand,
} from "./commands-infra.js";
import { opsCommand } from "./commands-ops.js";
import { policyCommand } from "./commands-policy.js";
import {
  localCommand,
  registryCommand,
  signerCommand,
  secretsCommand,
  trustCommand,
} from "./commands-local.js";
import { dnsCommand } from "./commands-dns.js";
import { appImagesCommand, evalCommand } from "./commands-delivery.js";
import {
  doctorCommand,
  journalCommand,
  validateCommand,
} from "./commands-read.js";
import type { CommandSpec } from "./context.js";

export { usage } from "./usage.js";

/**
 * The command table. `mutations` lists the actions that mutate an environment;
 * keep it in step with the usage text.
 */
export const COMMANDS: ReadonlyMap<string, CommandSpec> = new Map<
  string,
  CommandSpec
>([
  ["doctor", { mutations: [], noAction: true, run: doctorCommand }],
  ["validate", { mutations: [], noAction: true, run: validateCommand }],
  ["status", { mutations: [], noAction: true, run: statusCommand }],
  ["journal", { mutations: [], noAction: true, run: journalCommand }],
  ["ops", { mutations: [], run: opsCommand }],
  // Edits the repository (desired state) only; the cluster follows `platform up`.
  ["policy", { mutations: [], run: policyCommand }],
  ["cluster", { mutations: ["up", "stop", "destroy"], run: clusterCommand }],
  [
    "platform",
    {
      mutations: [
        "bootstrap",
        "up",
        "gate-check",
        "stop",
        "destroy",
        "uninstall",
      ],
      run: platformCommand,
    },
  ],
  ["data", { mutations: ["export", "restore"], run: dataCommand }],
  // prune deletes past-retention backups behind a terminal consent (ADR 0155); policy only prints.
  ["backup", { mutations: ["prune"], run: backupCommand }],
  ["app", { mutations: ["up", "down"], run: appCommand }],
  ["local", { mutations: ["up", "down"], run: localCommand }],
  ["signer", { mutations: ["swap-key"], run: signerCommand }],
  ["registry", { mutations: ["rotate-credentials"], run: registryCommand }],
  // Every secrets and trust action mutates, so each one needs --environment.
  [
    "secrets",
    {
      mutations: ["sync", "smtp", "tokens", "backup"],
      alwaysMutates: true,
      run: secretsCommand,
    },
  ],
  ["trust", { mutations: ["install"], alwaysMutates: true, run: trustCommand }],
  // Writes or removes the host resolver file (ADR 0132); each action changes the host.
  ["dns", { mutations: ["install", "uninstall"], run: dnsCommand }],
  // Reads one application repository directory with git; it never touches an environment.
  ["eval", { mutations: [], noAction: true, run: evalCommand }],
  // Reads one application's VERSION and images.json (ADR 0170); it never touches an environment.
  ["app-images", { mutations: [], noAction: true, run: appImagesCommand }],
]);

export function isMutating(
  spec: CommandSpec,
  action: string | undefined,
): boolean {
  return (
    spec.mutations.length > 0 &&
    (spec.mutations.includes(action ?? "") || spec.alwaysMutates === true)
  );
}
