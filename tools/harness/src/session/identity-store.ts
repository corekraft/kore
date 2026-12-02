import type { CliDeps } from "../runtime/index.js";

export const WIZARD = "tools/harness/wizards/identities.sh";

const ACCOUNT = "kore";

export type RoleToken = { token: string } | { error: string };

const TRANSFER_STEP = `bash ${WIZARD} --transfer <user@host>`;

const STORE_RELATIVE = ".config/kore/identities.sops.json";
const AGE_KEY_RELATIVE = ".config/sops/age/keys.txt";

const valueOf = (read: {
  stdout: string;
  code: number;
}): RoleToken | undefined => {
  const value = read.stdout.trim();
  return read.code === 0 && value !== "" ? { token: value } : undefined;
};

async function fromMacKeychain(
  deps: CliDeps,
  service: string,
  identity: string,
): Promise<RoleToken> {
  const read = await deps.runner.run("security", [
    "find-generic-password",
    "-s",
    service,
    "-a",
    ACCOUNT,
    "-w",
  ]);
  return (
    valueOf(read) ?? {
      error: `The ${identity} identity is missing: keychain item ${service} was not found. Create it with \`bash ${WIZARD}\`, then rerun.`,
    }
  );
}

async function fromSopsStore(
  deps: CliDeps,
  item: string,
  identity: string,
): Promise<RoleToken> {
  const home = deps.env["HOME"];
  if (home === undefined || home === "") {
    return {
      error: `The ${identity} identity is missing: HOME is not set, so the identity store ~/${STORE_RELATIVE} cannot be found. Set HOME, then rerun.`,
    };
  }
  const store = `${home}/${STORE_RELATIVE}`;
  if (!(await deps.fs.exists(store))) {
    return {
      error: `The ${identity} identity is missing: the identity store ${store} was not found. From the Mac, run \`${TRANSFER_STEP}\`, then rerun.`,
    };
  }
  const read = await deps.runner.run("sops", [
    "decrypt",
    "--extract",
    JSON.stringify([item]),
    store,
  ]);
  return (
    valueOf(read) ?? {
      error: `The ${identity} identity is missing: item ${item} could not be read from ${store} (it is absent, or sops could not decrypt it with the age key ${home}/${AGE_KEY_RELATIVE}). From the Mac, run \`${TRANSFER_STEP}\`, then rerun.`,
    }
  );
}

export const identityItem = (
  deps: CliDeps,
  item: string,
  identity: string,
): Promise<RoleToken> =>
  deps.platform === "linux"
    ? fromSopsStore(deps, item, identity)
    : fromMacKeychain(deps, item, identity);
