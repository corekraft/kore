import { readFile, realpath, stat } from "node:fs/promises";
import { join, posix } from "node:path";
import {
  decideDeliveryPass,
  readDeliveryPassFacts,
} from "../app-release/index.js";
import {
  evaluateApp,
  gitAppSource,
  planAppImages,
  type PathKind,
} from "../delivery/index.js";
import { CommandError, type Runner } from "../runtime/index.js";
import type { CommandContext } from "./context.js";
import { boolFlag, stringFlag, type ParsedArgs } from "./flags.js";
import { print } from "./output.js";

export { appCheckCommand } from "./commands-app-check.js";
export { imagesCommand } from "./commands-images.js";
export { n1Command } from "./commands-n1.js";
export { ticketResultCommand } from "./commands-ticket-result.js";

const SHAPE = 'such as {"1.2.2+def5678": "sha256:<hex>"}';
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export async function appImagesCommand(
  context: CommandContext,
): Promise<number> {
  const dir = context.parsed.positional[0];
  if (dir === undefined) {
    throw new Error(
      "app-images needs the app directory: kore app-images <dir>",
    );
  }
  const plan = await planAppImages({
    versionText: await readOptionalText(join(dir, "VERSION")),
    imagesText: await readOptionalText(join(dir, "images.json")),
    migrations: (await kindOfPath(join(dir, "migrations"))) === "directory",
    kindOf: (path) => kindOfPath(join(dir, path)),
    realPathOf: (path) => realPathOfPath(join(dir, path)),
  });
  print(plan, true);
  return 0;
}

async function kindOfPath(path: string): Promise<PathKind | undefined> {
  try {
    const info = await stat(path);
    if (info.isDirectory()) {
      return "directory";
    }
    return info.isFile() ? "file" : undefined;
  } catch (error) {
    if (isMissing(error)) {
      return undefined;
    }
    throw error;
  }
}

async function realPathOfPath(path: string): Promise<string | undefined> {
  try {
    return await realpath(path);
  } catch (error) {
    if (isMissing(error)) {
      return undefined;
    }
    throw error;
  }
}

function isMissing(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === "ENOENT"
  );
}

export async function deliveryPassCommand(
  context: CommandContext,
): Promise<number> {
  const path = stringFlag(context.parsed, "input");
  if (path === undefined) {
    throw new Error(
      "delivery-pass needs the facts file: kore delivery-pass --input <file.json>",
    );
  }
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch (error) {
    throw new Error(
      `delivery-pass cannot read the facts file ${path}: ${error instanceof Error ? error.message : String(error)}. To fix: pass --input with a readable JSON file`,
    );
  }
  const { input, ports } = readDeliveryPassFacts(text);
  const decision = await decideDeliveryPass(
    context.repository.environment,
    input,
    ports,
  );
  print(decision, true);
  return 0;
}

export async function evalCommand(context: CommandContext): Promise<number> {
  const { parsed } = context;
  const dir = parsed.positional[0];
  if (dir === undefined) {
    throw new Error(
      "eval needs the app directory: kore eval <dir> --base <ref> --version <semver>+<sha> --digest sha256:<hex>",
    );
  }
  const base = requiredFlag(
    parsed,
    "base",
    "eval needs --base <ref>, the commit the candidate is compared with",
  );
  const version = requiredFlag(
    parsed,
    "version",
    "eval needs --version <semver>+<sha>, such as 1.2.3+abc1234",
  );
  const digest = requiredFlag(
    parsed,
    "digest",
    "eval needs --digest sha256:<hex> of the candidate image",
  );
  const publishedPath = stringFlag(parsed, "published");
  const published =
    publishedPath === undefined
      ? undefined
      : await readPublished(publishedPath);
  const today =
    stringFlag(parsed, "today") ?? new Date().toISOString().slice(0, 10);
  if (!DATE.test(today)) {
    throw new Error(`eval: --today must be a date as YYYY-MM-DD; got ${today}`);
  }
  const app = await appLocation(
    context.runner,
    dir,
    stringFlag(parsed, "folder"),
  );
  const report = await evaluateApp(
    gitAppSource({
      runner: context.runner,
      dir: app.repository,
      base,
      folder: app.folder,
      readText: readOptionalText,
    }),
    {
      version,
      digest,
      published,
      today,
      carriesPlan: boolFlag(parsed, "carries-plan"),
      identitySource: boolFlag(parsed, "identity-source"),
      plaintextScan: boolFlag(parsed, "plaintext-scan")
        ? { runner: context.runner, dir: app.appDir }
        : undefined,
      n1: {
        runner: context.runner,
        dir: app.appDir,
        baseEnv: process.env,
        apply: stringFlag(parsed, "n1-apply"),
        previousSuite: stringFlag(parsed, "n1-previous-suite"),
        databaseUrl: process.env.KORE_EVAL_SCRATCH_DATABASE_URL,
        result: stringFlag(parsed, "n1-result"),
      },
    },
  );
  print(report, true);
  return report.verdict === "pass" ? 0 : 1;
}

type AppLocation = { repository: string; folder: string; appDir: string };

async function appLocation(
  runner: Runner,
  dir: string,
  folderFlag: string | undefined,
): Promise<AppLocation> {
  if (folderFlag !== undefined) {
    const folder = appFolder(folderFlag);
    return {
      repository: dir,
      folder,
      appDir: folder === "." ? dir : join(dir, folder),
    };
  }
  const { repository, prefix } = await gitLocation(runner, dir);
  return { repository, folder: appFolder(prefix), appDir: dir };
}

async function gitLocation(
  runner: Runner,
  dir: string,
): Promise<{ repository: string; prefix: string }> {
  let stdout: string;
  try {
    ({ stdout } = await runner.run("git", [
      "-C",
      dir,
      "rev-parse",
      "--show-toplevel",
      "--show-prefix",
    ]));
  } catch (error) {
    throw new Error(
      `eval could not find the app folder of ${dir} with git: ${gitReason(error)}. Check that git is installed and that <dir> is inside a git repository, or pass --folder <path> with the repository as <dir>`,
    );
  }
  const [repository = "", prefix = ""] = stdout.split("\n");
  return { repository, prefix };
}

function gitReason(error: unknown): string {
  if (error instanceof CommandError) {
    return error.result.stderr.trim();
  }
  return error instanceof Error ? error.message : String(error);
}

function appFolder(value: string): string {
  const folder = posix.normalize(value).replace(/\/+$/, "") || ".";
  if (value.startsWith("/") || folder === ".." || folder.startsWith("../")) {
    throw new Error(
      `eval --folder must be a relative folder inside the repository, such as apps/undercurrent; got "${value}". Give a path under <dir> with no leading "/" and no "..", or leave --folder out and give <dir> as the app's folder inside its git repository`,
    );
  }
  return folder;
}

function requiredFlag(
  parsed: ParsedArgs,
  name: string,
  message: string,
): string {
  const value = stringFlag(parsed, name);
  if (value === undefined) {
    throw new Error(message);
  }
  return value;
}

async function readPublished(path: string): Promise<Record<string, string>> {
  const shapeError = new Error(
    `eval: --published ${path} must be a JSON object of version to digest, ${SHAPE}`,
  );
  const text = await readFile(path, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    if (error instanceof SyntaxError) {
      throw shapeError;
    }
    throw error;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw shapeError;
  }
  const published: Record<string, string> = {};
  for (const [version, digest] of Object.entries(parsed)) {
    if (typeof digest !== "string") {
      throw shapeError;
    }
    published[version] = digest;
  }
  return published;
}

async function readOptionalText(path: string): Promise<string | undefined> {
  try {
    return await readFile(path, "utf8");
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === "ENOENT"
    ) {
      return undefined;
    }
    throw error;
  }
}
