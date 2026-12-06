export const DEFAULT_REPOSITORY = "corekraft/kore";

export const REPOSITORY_OPTIONS: Readonly<Record<"repo", "string">> = {
  repo: "string",
};

const OWNER_AND_NAME = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;

export type RepositoryFlag =
  { ok: true; value: string | undefined } | { ok: false; error: string };

export function readRepository(
  options: Readonly<Record<string, string | boolean>>,
): RepositoryFlag {
  const flag = options["repo"];
  if (flag === undefined) {
    return { ok: true, value: undefined };
  }
  if (typeof flag === "string" && OWNER_AND_NAME.test(flag)) {
    return { ok: true, value: flag };
  }
  const given = typeof flag === "string" ? `"${flag}"` : "no value";
  return {
    ok: false,
    error: `--repo takes owner/name, such as ${DEFAULT_REPOSITORY}; it got ${given}`,
  };
}
