import { join } from "node:path";
import type { CommandContext } from "../runtime/index.js";
import { fail, FAILED } from "./output.js";
import { admit } from "./spawn-hc-admit.js";
import { startSession } from "./spawn-hc-start.js";
import { startLedgerWatch } from "./spawn-hc-watch.js";
import { productBriefFor } from "./spawn-product.js";
import { recordHostSample } from "./spawn-sample.js";

/** `session spawn` on hc: records the session, starts it as one hc run of the exec wrapper, then starts the ledger watch. It never waits: collect the result with session wait. */
export async function spawnHc(context: CommandContext): Promise<number> {
  const { json, deps } = context;
  const admitted = await admit(context);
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
