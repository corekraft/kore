import {
  appImageTrustFlag,
  featureEnabled,
  goldenPathAppImagesFlag,
} from "../config/index.js";
import { lockAppImage } from "../images/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag, type ParsedArgs } from "./flags.js";
import { print } from "./output.js";

function requiredFlag(parsed: ParsedArgs, name: string): string {
  const value = stringFlag(parsed, name);
  if (value === undefined) {
    throw new Error(
      `images lock needs --${name}; see kore images lock in the usage`,
    );
  }
  return value;
}

function requireFlagOn(context: CommandContext, flag: string): void {
  if (!featureEnabled(context.repository.environment, flag)) {
    throw new Error(
      `images lock needs the flag ${flag}, which is off for ${context.environmentName}; only harness flag activate turns it on, after a recorded outcome`,
    );
  }
}

export async function imagesCommand(context: CommandContext): Promise<number> {
  if (context.action !== "lock") {
    throw new Error(
      `images has one action, lock; run kore images lock --environment <name> --service <name> --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex>`,
    );
  }
  requireFlagOn(context, goldenPathAppImagesFlag);
  requireFlagOn(context, appImageTrustFlag);
  const { parsed, repository } = context;
  const request = {
    service: requiredFlag(parsed, "service"),
    commit: requiredFlag(parsed, "commit"),
    frontend: requiredFlag(parsed, "frontend"),
    bff: requiredFlag(parsed, "bff"),
  };
  return await context.mutate("images lock", async (runner) => {
    const entry = await lockAppImage(runner, repository, request);
    print(entry, context.json);
    return 0;
  });
}
