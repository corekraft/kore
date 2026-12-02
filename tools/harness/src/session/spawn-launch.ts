import type { CommandContext } from "../runtime/index.js";
import { resolveTier, undefinedRoleError } from "./agent-definition.js";
import { writerExperiment } from "./spawn-experiment.js";
import { tierOf, type TierOrigin } from "./tier-source.js";

export type Launch = { model: string; effort: string; origin: TierOrigin };

async function launchTier(
  deps: CommandContext["deps"],
  role: string,
  flags: { model: string | undefined; effort: string | undefined },
): Promise<{ model: string; effort: string } | { error: string }> {
  const undefinedRole = await undefinedRoleError(deps, role);
  if (undefinedRole !== undefined) {
    return { error: undefinedRole };
  }
  return resolveTier(deps, role, flags);
}

export async function launchOf(
  deps: CommandContext["deps"],
  role: string,
  options: CommandContext["options"],
): Promise<Launch | { error: string }> {
  const flag = (name: "model" | "effort") =>
    typeof options[name] === "string" ? options[name] : undefined;
  const origin = await tierOf(deps, options);
  const sampled = writerExperiment({
    role,
    model: flag("model"),
    origin,
    env: deps.env,
    now: deps.clock.now(),
    random: deps.random,
  });
  if (sampled !== undefined && "error" in sampled) {
    return sampled;
  }
  const resolved = await launchTier(
    deps,
    role,
    sampled === undefined
      ? { model: flag("model"), effort: flag("effort") }
      : { model: undefined, effort: sampled.effort },
  );
  if ("error" in resolved) {
    return resolved;
  }
  if (sampled === undefined) {
    return { ...resolved, origin };
  }
  return {
    model: sampled.model ?? resolved.model,
    effort: sampled.effort,
    origin: sampled.tier,
  };
}
