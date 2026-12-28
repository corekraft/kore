import type { Environment } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import {
  installResolver,
  resolverState,
  resolverTarget,
  type ResolverHost,
} from "./resolver.js";

export interface EnsureOptions {
  confirm?: ((question: string) => Promise<boolean>) | undefined;
}

export type EnsureResult =
  | { status: "unchanged" | "installed" | "updated"; path: string }
  | { status: "skipped" | "foreign"; path: string; next: string };

export async function ensureResolver(
  environment: Environment,
  runner: Runner,
  host: ResolverHost,
  options: EnsureOptions,
): Promise<EnsureResult> {
  const target = resolverTarget(environment);
  const state = resolverState(target, await host.read(target.path));
  if (state === "current") {
    return { status: "unchanged", path: target.path };
  }
  if (state === "foreign") {
    return {
      status: "foreign",
      path: target.path,
      next: `${target.path} exists and was not written by kore, so it was left alone; move it aside, then run kore dns install --environment ${environment.name}`,
    };
  }
  if (options.confirm === undefined) {
    return {
      status: "skipped",
      path: target.path,
      next: `no terminal to ask on, so ${target.path} was not installed; a start without a terminal is complete without it. Only to make ${target.zone} names resolve on this machine, run kore dns install --environment ${environment.name} in a terminal`,
    };
  }
  const ask = options.confirm;
  return await installResolver(environment, runner, host, {
    yes: false,
    confirm: async (question) => {
      if (await ask(question)) {
        return true;
      }
      throw new Error(
        `kore dns install was not confirmed; nothing was written to ${target.path}; rerun kore local up and answer y, or run kore dns install --environment ${environment.name}`,
      );
    },
  });
}
