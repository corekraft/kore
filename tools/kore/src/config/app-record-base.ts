import type { Runner } from "../runtime/index.js";
import { organizationChangeErrors } from "./app-record-rules.js";

export const defaultRecordBase = "origin/main";

export interface ImmutabilityRecord {
  stem: string;
  file: string;
  organization: string;
}

export interface ImmutabilityCheck {
  root: string;
  runner: Runner;
  recordBase?: string | undefined;
  records: readonly ImmutabilityRecord[];
}

export interface ImmutabilityReport {
  errors: string[];
  warnings: string[];
}

async function resolves(
  runner: Runner,
  root: string,
  ref: string,
): Promise<boolean> {
  try {
    await runner.run(
      "git",
      ["rev-parse", "--verify", "--quiet", `${ref}^{commit}`],
      { capture: true, cwd: root },
    );
    return true;
  } catch {
    return false;
  }
}

async function presentAt(
  runner: Runner,
  root: string,
  ref: string,
  file: string,
): Promise<boolean> {
  const listing = await runner.run(
    "git",
    ["ls-tree", "--full-tree", "--name-only", ref, "--", file],
    { capture: true, cwd: root },
  );
  return listing.stdout.split("\n").includes(file);
}

async function baseText(
  runner: Runner,
  root: string,
  ref: string,
  file: string,
): Promise<string | undefined> {
  try {
    if (!(await presentAt(runner, root, ref, file))) {
      return undefined;
    }
    return (
      await runner.run("git", ["show", `${ref}:${file}`], {
        capture: true,
        cwd: root,
      })
    ).stdout;
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(
      `could not read ${file} at ${ref} to compare its organization: ${detail}. Repair the git repository at ${root} (git fsck names corrupt objects), or pass --record-base <ref> to compare against a ref that reads cleanly.`,
      { cause: error },
    );
  }
}

function baseOrganization(text: string | undefined): string | undefined {
  if (text === undefined) {
    return undefined;
  }
  try {
    const spec: unknown = (JSON.parse(text) as { spec?: unknown }).spec;
    const organization =
      typeof spec === "object" && spec !== null
        ? (spec as { organization?: unknown }).organization
        : undefined;
    return typeof organization === "string" ? organization : undefined;
  } catch {
    return undefined;
  }
}

export async function immutabilityReport(
  check: ImmutabilityCheck,
): Promise<ImmutabilityReport> {
  const { root, runner, recordBase, records } = check;
  const ref = recordBase ?? defaultRecordBase;
  if (!(await resolves(runner, root, ref))) {
    return recordBase !== undefined
      ? {
          errors: [
            `--record-base ${recordBase} does not resolve to a commit; name a commit that exists in this repository, or drop the flag to compare against ${defaultRecordBase}`,
          ],
          warnings: [],
        }
      : {
          errors: [],
          warnings: [
            `the organization immutability check was not run: ${defaultRecordBase} does not resolve (no git or no origin); pass --record-base <ref> to compare against another ref`,
          ],
        };
  }
  const errors: string[] = [];
  for (const record of records) {
    const base = baseOrganization(
      await baseText(runner, root, ref, record.file),
    );
    errors.push(
      ...organizationChangeErrors({
        file: record.file,
        name: record.stem,
        base,
        current: record.organization,
        ref,
      }),
    );
  }
  return { errors, warnings: [] };
}
