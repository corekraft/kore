import { bundleCommit, type CommandContext } from "../runtime/index.js";
import { bundleGate } from "./spawn-bundle.js";
import { recordFactoryTicket, type ShareOf } from "./spawn-factory.js";
import { admit } from "./spawn-hc-admit.js";

export type { ShareOf } from "./spawn-factory.js";

export async function admitAndRecord(
  context: CommandContext,
  shareOf: ShareOf,
): Promise<Awaited<ReturnType<typeof admit>>> {
  const role = context.options["role"];
  const bundle = await bundleGate(
    context.deps,
    bundleCommit,
    typeof role === "string" ? role : undefined,
  );
  if (bundle !== undefined) {
    return bundle;
  }
  const admitted = await admit(context);
  if (!("error" in admitted)) {
    await recordFactoryTicket(
      context.deps,
      admitted.reserved.main,
      admitted.requested.values.role,
      admitted.requested.idea,
      shareOf,
    );
  }
  return admitted;
}
