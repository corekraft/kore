import { join } from "node:path";
import type { CommandContext } from "../runtime/index.js";
import { fail, FAILED } from "./output.js";
import { admitAndRecord, type ShareOf } from "./spawn-hc-admit-record.js";
import { startSession } from "./spawn-hc-start.js";
import { startLedgerWatch } from "./spawn-hc-watch.js";
import { productBriefFor } from "./spawn-product.js";
import { recordHostSample } from "./spawn-sample.js";

export async function spawnHc(
  context: CommandContext,
  shareOf: ShareOf,
): Promise<number> {
  const { json, deps } = context;
  const admitted = await admitAndRecord(context, shareOf);
  if ("error" in admitted) {
    return fail(deps, json, admitted.code, admitted.error);
  }
  const product = await productBriefFor(
    deps,
    admitted.reserved.main,
    admitted.requested.values.role,
    admitted.requested.idea,
  );
  const started = await startSession(deps, admitted, product);
  if ("error" in started) {
    return fail(deps, json, FAILED, started.error);
  }
  const { values } = admitted.requested;
  const { main } = admitted.reserved;
  await recordHostSample(deps, admitted.terminals, {
    name: values.name,
    terminal: started.terminal,
  });
  await startLedgerWatch(deps, admitted.terminals, {
    bundle: join(main, "skills", "bin", "harness.mjs"),
    main,
    parent: admitted.parent.parent,
  });
  const verified = started.verified;
  deps.stdout(
    json
      ? `${JSON.stringify({ name: values.name, terminal: started.terminal, model: values.model, role: values.role, effort: values.effort, ...(verified === undefined ? {} : { modelVerified: verified }) })}\n`
      : `Spawned ${values.name} (${values.model}) on hc terminal ${started.terminal}; collect its result with \`session wait ${values.name}\`.\n${verified === undefined ? "" : `model verified: ${verified}\n`}`,
  );
  return 0;
}
