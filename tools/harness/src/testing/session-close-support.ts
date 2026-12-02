import type { FakeResponse } from "./runner-support.js";

export const gitCommon: FakeResponse = {
  match: (c, a) => c === "git" && a.includes("--git-common-dir"),
  result: { stdout: "/main/.git\n" },
};

export const stateFile = (name: string): string =>
  `/main/.kore/state/sessions/${name}.json`;
