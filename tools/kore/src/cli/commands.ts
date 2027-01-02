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
  appSecretCommand,
  localCommand,
  registryCommand,
  signerCommand,
  secretsCommand,
  trustCommand,
} from "./commands-local.js";
import { dnsCommand } from "./commands-dns.js";
import {
  appImagesCommand,
  appCheckCommand,
  deliveryPassCommand,
  evalCommand,
  imagesCommand,
  n1Command,
  ticketResultCommand,
} from "./commands-delivery.js";
import {
  doctorCommand,
  journalCommand,
  validateCommand,
} from "./commands-read.js";
import { join } from "node:path";
import type { CommandContext, CommandSpec } from "./context.js";
import { stringFlag } from "./flags.js";
import { print } from "./output.js";
import { readHandoff } from "../relay/handoff.js";
import { DEFAULT_LIMIT, fileState, relayRun } from "../relay/run.js";
import { withEnvironmentLock } from "../runtime/index.js";
import {
  consentStopCommand,
  serviceCommand,
  ticketWorkCloseCommand,
  ticketWorkCommand,
} from "./commands-product.js";

export { usage } from "./usage.js";

export async function relayCommand(context: CommandContext): Promise<number> {
  const usage = "Usage: kore relay run --goal <issue> --owner <login> [--limit <n>]";
  const goal = Number(stringFlag(context.parsed, "goal"));
  const owner = stringFlag(context.parsed, "owner");
  const limit = Number(stringFlag(context.parsed, "limit") ?? DEFAULT_LIMIT);
  if (context.action !== "run") {
    throw new Error(`kore relay has one action, run, and got ${context.action ?? "none"}. ${usage}`);
  }
  if (!Number.isInteger(goal) || goal < 1 || owner === undefined || !Number.isInteger(limit) || limit < 1) {
    throw new Error(`kore relay run needs --goal <issue number> and --owner <login>, and --limit as a whole number from 1, default ${DEFAULT_LIMIT}. ${usage}`);
  }
  const root = context.repository.root;
  const state = fileState(join(root, ".kore", "state", "relay", `run-${goal}.json`));
  const locked = <T>(name: string, work: () => Promise<T>) => withEnvironmentLock(root, name, work);
  await relayRun({ goal, owner, limit, repoRoot: root }, { runner: context.runner, state, locked, readHandoff: (slice, title) => readHandoff(root, slice, title) }, (tick) => print(tick, true));
  return 0;
}

export const COMMANDS: ReadonlyMap<string, CommandSpec> = new Map<
  string,
  CommandSpec
>([
  ["doctor", { mutations: [], noAction: true, run: doctorCommand }],
  ["validate", { mutations: [], noAction: true, run: validateCommand }],
  ["status", { mutations: [], noAction: true, run: statusCommand }],
  ["journal", { mutations: [], noAction: true, run: journalCommand }],
  ["ops", { mutations: [], run: opsCommand }],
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
  [
    "data",
    {
      mutations: ["export", "restore", "backup", "clone", "openbao-restore"],
      run: dataCommand,
    },
  ],
  [
    "backup",
    {
      mutations: ["prune", "ledger-copy", "write-credential"],
      run: backupCommand,
    },
  ],
  ["app", { mutations: ["up", "down"], run: appCommand }],
  ["local", { mutations: ["up", "down"], run: localCommand }],
  ["signer", { mutations: ["swap-key"], run: signerCommand }],
  ["registry", { mutations: ["rotate-credentials"], run: registryCommand }],
  [
    "secrets",
    {
      mutations: ["sync", "smtp", "tokens", "backup", "certificate"],
      alwaysMutates: true,
      run: secretsCommand,
    },
  ],
  ["trust", { mutations: ["install"], alwaysMutates: true, run: trustCommand }],
  ["dns", { mutations: ["install", "uninstall"], run: dnsCommand }],
  ["eval", { mutations: [], noAction: true, run: evalCommand }],
  ["app-check", { mutations: [], noAction: true, run: appCheckCommand }],
  ["n1", { mutations: [], noAction: true, run: n1Command }],
  [
    "lanes-proof",
    {
      mutations: [],
      run: async (context) =>
        (await import("../lanes-proof/index.js")).lanesProofCommand(context),
    },
  ],
  [
    "delivery-pass",
    { mutations: [], noAction: true, run: deliveryPassCommand },
  ],
  ["app-images", { mutations: [], noAction: true, run: appImagesCommand }],
  ["images", { mutations: ["lock", "copy-app"], run: imagesCommand }],
  ["app-secret", { mutations: [], noAction: true, run: appSecretCommand }],
  ["service", { mutations: [], run: serviceCommand }],
  ["ticket-result", { mutations: [], run: ticketResultCommand }],
  ["ticket-work", { mutations: [], noAction: true, run: ticketWorkCommand }],
  ["consent-stop", { mutations: [], noAction: true, run: consentStopCommand }],
  [
    "ticket-work-close",
    { mutations: [], noAction: true, run: ticketWorkCloseCommand },
  ],
  ["relay", { mutations: [], run: relayCommand }],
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
