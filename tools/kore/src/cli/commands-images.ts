import {
  appImageTrustFlag,
  featureEnabled,
  goldenPathAppImagesFlag,
  registryTailnetForwardFlag,
} from "../config/index.js";
import { copyAppImageService, lockAppImage } from "../images/index.js";
import type { CommandContext } from "./context.js";
import { stringFlag, type ParsedArgs } from "./flags.js";
import { print } from "./output.js";

function requiredFlag(
  parsed: ParsedArgs,
  name: string,
  action: string,
): string {
  const value = stringFlag(parsed, name);
  if (value === undefined) {
    throw new Error(
      `images ${action} needs --${name}; see kore images ${action} in the usage`,
    );
  }
  return value;
}

function requireFlagOn(
  context: CommandContext,
  flag: string,
  action: string,
): void {
  if (!featureEnabled(context.repository.environment, flag)) {
    throw new Error(
      `images ${action} needs the flag ${flag}, which is off for ${context.environmentName}; only harness flag activate turns it on, after a recorded outcome`,
    );
  }
}

async function lockCommand(context: CommandContext): Promise<number> {
  requireFlagOn(context, goldenPathAppImagesFlag, "lock");
  requireFlagOn(context, appImageTrustFlag, "lock");
  const { parsed, repository } = context;
  const request = {
    service: requiredFlag(parsed, "service", "lock"),
    commit: requiredFlag(parsed, "commit", "lock"),
    frontend: requiredFlag(parsed, "frontend", "lock"),
    bff: requiredFlag(parsed, "bff", "lock"),
    source: requiredFlag(parsed, "source", "lock"),
  };
  return await context.mutate("images lock", async (runner) => {
    const entry = await lockAppImage(runner, repository, request);
    print(entry, context.json);
    return 0;
  });
}

async function copyAppCommand(context: CommandContext): Promise<number> {
  requireFlagOn(context, registryTailnetForwardFlag, "copy-app");
  requireFlagOn(context, appImageTrustFlag, "copy-app");
  const { parsed, repository } = context;
  const service = requiredFlag(parsed, "service", "copy-app");
  return await context.mutate("images copy-app", async (runner) => {
    const result = await copyAppImageService(repository, runner, service);
    print(result, context.json);
    return 0;
  });
}

export async function imagesCommand(context: CommandContext): Promise<number> {
  if (context.action === "lock") {
    return await lockCommand(context);
  }
  if (context.action === "copy-app") {
    return await copyAppCommand(context);
  }
  throw new Error(
    `images takes the action lock or copy-app, not ${context.action ?? "none"}; run kore images lock --environment <name> --service <name> --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> --source <folder>, or kore images copy-app --environment <name> --service <name>`,
  );
}
