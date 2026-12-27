import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { CliDeps, FileSystem } from "../runtime/index.js";
import { JudgeError } from "./errors.js";

const BROKEN_POINTER = new Set(["ENOENT", "ENOTDIR"]);

async function commonCheckout(
  fs: FileSystem,
  checkout: string,
): Promise<string | undefined> {
  const pointer = join(checkout, ".git");
  if (await fs.isDirectory(pointer)) {
    return checkout;
  }
  let link: string;
  try {
    link = await fs.readFile(pointer);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
  const gitdir = resolve(checkout, /^gitdir: (.+)$/m.exec(link)?.[1] ?? ".");
  const common = await fs.readFile(join(gitdir, "commondir"));
  return dirname(resolve(gitdir, common.trim()));
}

async function checkoutHolding(
  fs: FileSystem,
  folder: string,
): Promise<string | undefined> {
  let at = resolve(folder);
  let main = await commonCheckout(fs, at);
  while (main === undefined && dirname(at) !== at) {
    at = dirname(at);
    main = await commonCheckout(fs, at);
  }
  return main;
}

export async function mainCheckoutOf(
  { fs, bundleUrl, cwd }: Pick<CliDeps, "fs" | "bundleUrl" | "cwd">,
  act: string,
): Promise<string> {
  const bundle =
    bundleUrl === undefined
      ? undefined
      : resolve(dirname(fileURLToPath(bundleUrl)), "../..");
  let main: string | undefined;
  try {
    main =
      (bundle === undefined ? undefined : await commonCheckout(fs, bundle)) ??
      (await checkoutHolding(fs, cwd));
  } catch (error) {
    const { code, message } = error as NodeJS.ErrnoException;
    if (typeof code !== "string") {
      throw error;
    }
    const next = BROKEN_POINTER.has(code)
      ? "Run the command and the harness bundle from a whole git checkout, then rerun."
      : `Check that ${bundle ?? cwd} exists and is readable (${code}), then rerun.`;
    throw new JudgeError(
      `The role of this session cannot be checked: the main checkout cannot be found from ${bundle ?? cwd} or ${cwd} (${message}). ${next}`,
    );
  }
  if (main === undefined) {
    const where =
      bundle === undefined
        ? `the path of the harness bundle is not known, and ${cwd} is in no main checkout`
        : `no main checkout holds ${bundle} or ${cwd}`;
    throw new JudgeError(
      `Not allowed to ${act} this pull request: ${where}. Run it from the main checkout.`,
    );
  }
  return main;
}
