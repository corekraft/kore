import { randomBytes } from "node:crypto";
import { readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import type { KeycloakTestUsers } from "./keycloak-test-user.js";

export interface SavedPerson {
  kubeContext?: string;
  username?: string;
  subject?: string;
}

type Users = Pick<KeycloakTestUsers, "findIdByUsername" | "remove">;

const stateFile = (state: string): string => join(state, "proof-person.json");

export async function saveState(
  state: string,
  saved: SavedPerson,
): Promise<void> {
  const temporary = join(
    state,
    `proof-person.${randomBytes(4).toString("hex")}.tmp`,
  );
  await writeFile(temporary, JSON.stringify(saved));
  await rename(temporary, stateFile(state));
}

export async function loadState(
  state: string,
): Promise<SavedPerson | undefined> {
  try {
    return JSON.parse(await readFile(stateFile(state), "utf8")) as SavedPerson;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      return undefined;
    }
    throw error;
  }
}

export function refuseOtherContext(
  kubeContext: string,
  state: string,
  earlier: SavedPerson | undefined,
): void {
  if (earlier === undefined) {
    return;
  }
  if (earlier.kubeContext === undefined) {
    throw new Error(
      `The saved state ${stateFile(state)} has no kube context, so the environment of its person is unknown. Nothing was changed. Remove the person it names by hand in the environment where it was made, then delete that file.`,
    );
  }
  if (earlier.kubeContext !== kubeContext) {
    throw new Error(
      `The saved state ${stateFile(state)} was made in kube context "${earlier.kubeContext}", not "${kubeContext}". Nothing was changed. Switch to kube context "${earlier.kubeContext}", remove the person it names by hand there, then delete that file.`,
    );
  }
}

export async function removeEarlierPerson(
  users: Users,
  earlier: SavedPerson | undefined,
): Promise<void> {
  if (earlier === undefined) {
    return;
  }
  const subject =
    earlier.subject ??
    (earlier.username === undefined
      ? undefined
      : await users.findIdByUsername(earlier.username));
  if (subject !== undefined) {
    await users.remove(subject);
  }
}

export async function forgetState(state: string): Promise<void> {
  await rm(stateFile(state), { force: true });
}
