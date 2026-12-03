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
