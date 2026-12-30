export const madeUpPrefix = "made-up-";
export const madeUpAccount = "made-up-payments";
const kubernetesLogin = "auth/kubernetes/login";

export interface MadeUpWrite {
  suborg: string;
  value: string;
}

export const madeUpWrites: readonly MadeUpWrite[] = [
  { suborg: "acme", value: "made-up-acme-value" },
  { suborg: "globex", value: "made-up-globex-value" },
];

export interface OpenBaoAnswer {
  status: number;
  body: unknown;
}

export type OpenBaoPost = (
  path: string,
  body: unknown,
  token?: string,
) => Promise<OpenBaoAnswer>;

export interface MadeUpDeps {
  post: OpenBaoPost;
  print: (line: string) => void;
}

export interface MadeUpOutcome {
  path: string;
  outcome: string;
}

export function madeUpPathOf(suborg: string): string {
  return `kore-workers/${suborg}/${madeUpAccount}`;
}

function refuseUnprefixed(writes: readonly MadeUpWrite[]): void {
  for (const write of writes) {
    if (!write.value.startsWith(madeUpPrefix)) {
      throw new Error(
        `The value for ${madeUpPathOf(write.suborg)} does not start with ${madeUpPrefix}. Nothing is sent to OpenBao. Give it a made-up value, such as made-up-acme-value, and run the program again.`,
      );
    }
  }
}

function clientTokenOf(body: unknown): string {
  const token = (body as { auth?: { client_token?: unknown } } | undefined)
    ?.auth?.client_token;
  if (typeof token !== "string" || token === "") {
    throw new Error(
      `OpenBao answered the login as ${madeUpAccount} with no client token. Nothing is written. Check the kubernetes auth role ${madeUpAccount} in the made-up-role stack.`,
    );
  }
  return token;
}

async function writeOne(
  deps: MadeUpDeps,
  jwt: string,
  write: MadeUpWrite,
): Promise<MadeUpOutcome> {
  const path = madeUpPathOf(write.suborg);
  const login = await deps.post(kubernetesLogin, {
    role: madeUpAccount,
    jwt,
  });
  if (login.status !== 200) {
    return {
      path,
      outcome: `refused: the login as ${madeUpAccount} returned status ${login.status}. Nothing is written to this path.`,
    };
  }
  const token = clientTokenOf(login.body);
  const answer = await deps.post(
    `secret/data/${path}`,
    { options: { cas: 0 }, data: { value: write.value } },
    token,
  );
  if (answer.status === 200 || answer.status === 204) {
    return { path, outcome: "written" };
  }
  return {
    path,
    outcome: `refused: status ${answer.status}. The role may only create a value, so a path that already holds one is not written again.`,
  };
}

export async function writeMadeUpValues(
  deps: MadeUpDeps,
  jwt: string,
  writes: readonly MadeUpWrite[] = madeUpWrites,
): Promise<MadeUpOutcome[]> {
  refuseUnprefixed(writes);
  const outcomes: MadeUpOutcome[] = [];
  for (const write of writes) {
    const outcome = await writeOne(deps, jwt, write);
    deps.print(`${outcome.path}: ${outcome.outcome}`);
    outcomes.push(outcome);
  }
  return outcomes;
}
