import { readFile } from "node:fs/promises";
import {
  appImageTrustFlag,
  featureEnabled,
  goldenPathAppImagesFlag,
  registryTailnetForwardFlag,
  releaseIntegrationParallelFlag,
  releaseVerifySubjects,
} from "../config/index.js";
import {
  copyAppImageService,
  lockAppImage,
  verifyRelease,
} from "../images/index.js";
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

async function readReleaseManifest(file: string): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(file, "utf8");
  } catch (error) {
    throw new Error(
      `images verify-release could not read ${file}: ${error instanceof Error ? error.message : String(error)}. To fix: pass the path of a <service>.release.json file`,
      { cause: error },
    );
  }
  try {
    const manifest: unknown = JSON.parse(text);
    return manifest;
  } catch (error) {
    throw new Error(
      `images verify-release: ${file} must be strict JSON (JSON-compatible YAML): ${String(error)}. To fix: correct the file, then rerun kore images verify-release`,
      { cause: error },
    );
  }
}

async function verifyReleaseCommand(context: CommandContext): Promise<number> {
  const file = context.parsed.positional[0];
  if (file === undefined) {
    throw new Error(
      "images verify-release needs the release file: kore images verify-release <file> --environment <name>",
    );
  }
  const manifest = await readReleaseManifest(file);
  const verdicts = await verifyRelease(
    context.runner,
    manifest,
    releaseVerifySubjects(context.repository),
    file,
    featureEnabled(
      context.repository.environment,
      releaseIntegrationParallelFlag,
    ),
  );
  print(
    context.json ? verdicts : verdicts.map((verdict) => verdict.line),
    context.json,
  );
  return verdicts.every((verdict) => verdict.ok) ? 0 : 1;
}

export async function imagesCommand(context: CommandContext): Promise<number> {
  if (context.action === "lock") {
    return await lockCommand(context);
  }
  if (context.action === "copy-app") {
    return await copyAppCommand(context);
  }
  if (context.action === "verify-release") {
    return await verifyReleaseCommand(context);
  }
  throw new Error(
    `images takes the action lock, copy-app or verify-release, not ${context.action ?? "none"}; run kore images lock --environment <name> --service <name> --commit <40 hex> --frontend sha256:<hex> --bff sha256:<hex> --source <folder>, kore images copy-app --environment <name> --service <name>, or kore images verify-release <file> --environment <name>`,
  );
}
