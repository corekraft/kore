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
} from "./commands-delivery.js";
import {
  doctorCommand,
  journalCommand,
  validateCommand,
} from "./commands-read.js";
import type { CommandContext, CommandSpec } from "./context.js";
import {
  attachmentEnabled,
  memoryAsyncStore,
  serviceStatusCommand,
  type AsyncRecordStore,
} from "../kore-api/index.js";

export { usage } from "./usage.js";

export async function serviceCommand(
  context: CommandContext,
  store: AsyncRecordStore = memoryAsyncStore(),
): Promise<number> {
  const { action, parsed, repository, environmentName } = context;
  if (action !== "status") {
    throw new Error(
      `kore service has one action, status, and got ${action ?? "none"}. Usage: kore service status <name>`,
    );
  }
  const name = parsed.positional[0];
  if (name === undefined) {
    throw new Error(
      "kore service status needs a service name. Usage: kore service status <name>",
    );
  }
  if (!attachmentEnabled(repository.environment)) {
    process.stdout.write(
      `Attachment is off in environment ${environmentName}: the feature "kore-api-attachment" is off, so kore service status reads no rows. Turn the feature on in the environment's overlay to read them.\n`,
    );
    return 0;
  }
  const records = await store.list();
  if (records.length === 0) {
    process.stdout.write(
      `No attachment records for service ${name}: no persistent attachment store is wired yet, so kore service status reads none. Records appear once the attachment store is wired.\n`,
    );
    return 1;
  }
  const result = serviceStatusCommand(name, records);
  process.stdout.write(result.text);
  return result.code;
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
    "delivery-pass",
    { mutations: [], noAction: true, run: deliveryPassCommand },
  ],
  ["app-images", { mutations: [], noAction: true, run: appImagesCommand }],
  ["images", { mutations: ["lock", "copy-app"], run: imagesCommand }],
  ["app-secret", { mutations: [], noAction: true, run: appSecretCommand }],
  ["service", { mutations: [], run: serviceCommand }],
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
