import type { CommandContext } from "./context.js";
import {
  attachmentEnabled,
  memoryStore,
  serviceStatusCommand,
  type RecordStore,
} from "../kore-api/index.js";

export async function serviceCommand(
  context: CommandContext,
  store: RecordStore = memoryStore(),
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
