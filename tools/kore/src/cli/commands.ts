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
import type { CommandSpec } from "./context.js";
import {
  consentStopCommand,
  serviceCommand,
  ticketWorkCloseCommand,
  ticketWorkCommand,
} from "./commands-product.js";

export { usage } from "./usage.js";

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
        context.action === "record"
          ? (await import("../lanes-proof/index.js")).lanesProofRecordCommand(
              context,
            )
          : (await import("../lanes-proof/index.js")).lanesProofCommand(
              context,
            ),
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
  [
    "relay",
    {
      mutations: [],
      run: async (context) =>
        (await import("./commands-relay.js")).relayCommand(context),
    },
  ],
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
