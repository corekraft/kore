export const ALLOWED_LIST_PATH = ".github/commit-identities.json";

export interface CommitIdentity {
  readonly short: string;
  readonly author: string;
  readonly committer: string;
}

export interface AllowList {
  readonly addresses: readonly string[];
  readonly botSuffixes: readonly string[];
}

function stringsUnder(parsed: unknown, key: "addresses" | "botSuffixes") {
  const value =
    typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)[key]
      : undefined;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    throw new Error(
      `The allowed list ${ALLOWED_LIST_PATH} needs a \`${key}\` list of strings. Fix: write it as {"addresses": [...], "botSuffixes": [...]} on the base branch, then rerun.`,
    );
  }
  return value as string[];
}

export function parseAllowList(text: string): AllowList {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(
      `The allowed list ${ALLOWED_LIST_PATH} is not valid JSON: ${reason}. Fix: write it as {"addresses": [...], "botSuffixes": [...]} on the base branch, then rerun.`,
    );
  }
  return {
    addresses: stringsUnder(parsed, "addresses"),
    botSuffixes: stringsUnder(parsed, "botSuffixes"),
  };
}

export function isAllowed(address: string, list: AllowList): boolean {
  const value = address.toLowerCase();
  return (
    list.addresses.some((listed) => listed.toLowerCase() === value) ||
    list.botSuffixes.some((suffix) => value.endsWith(suffix.toLowerCase()))
  );
}

function reasonFor(address: string): string {
  if (address === "") {
    return "the address is empty";
  }
  const at = address.lastIndexOf("@");
  if (at === -1) {
    return "the address has no @, so it names no domain";
  }
  return `the address is at ${address.slice(at + 1)}`;
}

function refusedField(
  commit: CommitIdentity,
  field: "author" | "committer",
  list: AllowList,
): string[] {
  const address = commit[field];
  return isAllowed(address, list)
    ? []
    : [
        `commit ${commit.short} ${field}: ${reasonFor(address)}, which is not on the allowed list`,
      ];
}

export function refusals(
  commits: readonly CommitIdentity[],
  list: AllowList,
): string[] {
  return commits.flatMap((commit) => [
    ...refusedField(commit, "author", list),
    ...refusedField(commit, "committer", list),
  ]);
}
