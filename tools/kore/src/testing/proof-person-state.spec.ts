import { mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test, vi } from "vitest";
import {
  forgetState,
  loadState,
  refuseOtherContext,
  removeEarlierPerson,
  saveState,
} from "./proof-person-state.js";

vi.mock(
  "node:fs/promises",
  async () => (await import("./memory-files.fixtures.js")).memoryFilesPromises,
);

const kubeContext = "k3d-kore-local";

async function emptyState(): Promise<string> {
  return mkdtemp(join(tmpdir(), "proof-person-state-"));
}

function fakeUsers() {
  const removed: string[] = [];
  const subjects = new Map([["proof-person-stopped", "subject-stopped"]]);
  return {
    removed,
    users: {
      findIdByUsername: async (username: string) => subjects.get(username),
      remove: async (subject: string) => {
        removed.push(subject);
      },
    },
  };
}

test("saves the state and loads it back, and loads nothing when none was saved", async () => {
  const state = await emptyState();
  expect(await loadState(state)).toBeUndefined();

  await saveState(state, {
    kubeContext,
    username: "proof-person-1",
    subject: "subject-1",
  });

  expect(await loadState(state)).toEqual({
    kubeContext,
    username: "proof-person-1",
    subject: "subject-1",
  });
  expect(await readdir(state)).toEqual(["proof-person.json"]);
});

test("accepts a saved state from the current kube context, and no saved state", () => {
  expect(() =>
    refuseOtherContext(kubeContext, "unused", undefined),
  ).not.toThrow();
  expect(() =>
    refuseOtherContext(kubeContext, "unused", { kubeContext, subject: "s" }),
  ).not.toThrow();
});

test("refuses a saved state from another kube context, and names that context", () => {
  expect(() =>
    refuseOtherContext(kubeContext, "/state", {
      kubeContext: "k3d-kore-remote",
      subject: "subject-earlier",
    }),
  ).toThrow(
    /made in kube context "k3d-kore-remote", not "k3d-kore-local".*Switch to kube context "k3d-kore-remote", remove the person it names by hand there/,
  );
});

test("refuses a saved state with no kube context, and says nothing was changed", () => {
  expect(() =>
    refuseOtherContext(kubeContext, "/state", { subject: "subject-earlier" }),
  ).toThrow(/has no kube context.*Nothing was changed/);
});

test("removes the person a saved state names by its user id", async () => {
  const fake = fakeUsers();

  await removeEarlierPerson(fake.users, {
    kubeContext,
    subject: "subject-earlier",
  });

  expect(fake.removed).toEqual(["subject-earlier"]);
});

test("removes the person a saved state names by its username", async () => {
  const fake = fakeUsers();

  await removeEarlierPerson(fake.users, {
    kubeContext,
    username: "proof-person-stopped",
  });

  expect(fake.removed).toEqual(["subject-stopped"]);
});

test("removes nothing when the saved state names no person, or there is none", async () => {
  const fake = fakeUsers();

  await removeEarlierPerson(fake.users, { kubeContext });
  await removeEarlierPerson(fake.users, undefined);

  expect(fake.removed).toEqual([]);
});

test("forgets the state file, and forgets nothing twice without an error", async () => {
  const state = await emptyState();
  await writeFile(join(state, "proof-person.json"), "{}");

  await forgetState(state);
  await forgetState(state);

  expect(await readdir(state)).toEqual([]);
});
