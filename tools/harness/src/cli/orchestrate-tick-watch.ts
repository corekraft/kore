import { join } from "node:path";
import type { CliDeps } from "../runtime/index.js";
import { startLedgerWatch, terminalsFor } from "../session/index.js";

export async function ensureLedgerWatch(
  deps: CliDeps,
  main: string,
): Promise<void> {
  const terminals = terminalsFor(deps);
  const parent = terminals.self();
  if (parent === undefined) {
    return;
  }
  await startLedgerWatch(deps, terminals, {
    bundle: join(main, "skills", "bin", "harness.mjs"),
    main,
    parent,
  });
}
