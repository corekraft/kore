// The proofs a flag can be activated on, for the flow constraint: the flag domain decides which recorded outcome counts, by the same rule activation applies (datedProofs). This reader only hands it the release chart lock and each overlay's production mark, and keeps the flag, environment and day of each. Read-only; the flow domain takes these as plain values (proof-activation.ts).
import {
  FlagError,
  datedProofs,
  environments,
  readOverlay,
} from "../flag/index.js";
import type { ProofStart } from "../flow/index.js";
import { IdeaRepository } from "../idea/index.js";
import type { CommandContext } from "../runtime/index.js";
import { releaseLock, root } from "./flag-command-helpers.js";

/** The environments whose overlay marks them production, where an owner waiver is not proof (ADR 0147). */
async function productionEnvironments(
  context: CommandContext,
  base: string,
): Promise<Set<string>> {
  const { fs } = context.deps;
  const production = new Set<string>();
  for (const environment of await environments(fs, base)) {
    if ((await readOverlay(fs, base, environment)).production === true) {
      production.add(environment);
    }
  }
  return production;
}

/**
 * Every proof flag activation would count, each as the flag and environment it proves and the day it was recorded.
 * A main-lock live run counts only against the release chart lock named by --chart-lock. A refusal from the flag domain, such as a chart lock it cannot read, comes back as an error.
 */
export async function verificationProofs(
  context: CommandContext,
): Promise<ProofStart[] | { error: string }> {
  try {
    const base = await root(context);
    const release = await releaseLock(context, base);
    const production = await productionEnvironments(context, base);
    const proofs = await datedProofs(
      new IdeaRepository(context.deps.fs, context.deps.clock, base),
      release,
      (environment) => production.has(environment),
    );
    return proofs.map(({ idea, flag, environment, at }) => ({
      idea,
      flag,
      environment,
      at,
    }));
  } catch (error) {
    if (error instanceof FlagError) {
      return { error: error.message };
    }
    throw error;
  }
}
