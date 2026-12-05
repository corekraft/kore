import type { CommandContext } from "../runtime/index.js";
import { recordFactoryTicket } from "./spawn-factory.js";
import { admit } from "./spawn-hc-admit.js";

export async function admitAndRecord(
  context: CommandContext,
): Promise<Awaited<ReturnType<typeof admit>>> {
  const admitted = await admit(context);
  if (!("error" in admitted)) {
    await recordFactoryTicket(
      context.deps,
      admitted.reserved.main,
      admitted.requested.values.role,
      admitted.requested.idea,
    );
  }
  return admitted;
}
