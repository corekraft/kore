import { vi } from "vitest";
import {
  activeReleaseRun,
  readReleasePull,
  releaseCheckGaps,
  releaseContentProof,
  type ReleaseProof,
} from "../judge/index.js";
import { contextOf, OK, reportOf } from "./judge-command-support.js";

export const LABEL = "autorelease: pending";
export const TITLE = "chore(main): release 0.52.0";
export const BODY = "the release body";
export const RECORD =
  "docs/domains/factory/decisions/0235-a-release-pull-request-lands-through-the-judge-on-a-release-content-proof.md";

export const releaseReport = () =>
  reportOf({ releaseProof: { result: "pass" } });

export const refusedReport = () =>
  reportOf({ ok: false, releaseProof: { result: "fail" } });

const FAILURE = { code: 1, stdout: "", stderr: "GitHub said no\n" };

const openRelease = () => ({
  title: TITLE,
  body: BODY,
  labels: [LABEL],
  merged: false,
  featOnMain: false,
});

type GitHub = ReturnType<typeof openRelease>;

function proofOf(github: GitHub): ReleaseProof {
  if (github.title !== TITLE) {
    return { ok: false, rule: 17, reason: "the title changed" };
  }
  if (github.body !== BODY) {
    return { ok: false, rule: 18, reason: "the body changed" };
  }
  return github.featOnMain
    ? { ok: false, rule: 9, reason: "a feat reached main" }
    : { ok: true, paths: [] };
}

function reads(github: GitHub, log: string[]): void {
  vi.mocked(releaseCheckGaps).mockResolvedValue([]);
  vi.mocked(activeReleaseRun).mockResolvedValue(undefined);
  vi.mocked(readReleasePull).mockImplementation(() =>
    Promise.resolve({
      release: true,
      merged: github.merged,
      labels: [...github.labels],
    }),
  );
  vi.mocked(releaseContentProof).mockImplementation(() => {
    log.push("proof");
    return Promise.resolve(proofOf(github));
  });
}

export function releaseMerge() {
  const github = openRelease();
  const log: string[] = [];
  const failing = new Set<string>();
  let atMerge = () => {};
  let failedCallMerges = false;
  const writes: Record<string, () => void> = {
    "--remove-label": () => {
      github.labels = [];
    },
    "--add-label": () => {
      github.labels = [LABEL];
    },
    merge: () => {
      github.merged = true;
      atMerge();
    },
  };
  const { context, run, stdout, stderr } = contextOf("42");
  run.mockImplementation((_command: string, args: readonly string[]) => {
    const step = (args[1] === "edit" ? args[5] : args[1]) ?? "";
    log.push(step);
    if (failing.has(step)) {
      github.merged ||= step === "merge" && failedCallMerges;
      return Promise.resolve(FAILURE);
    }
    writes[step]?.();
    return Promise.resolve(OK);
  });
  reads(github, log);
  return {
    context,
    run,
    stdout,
    stderr,
    github,
    log,
    failing,
    onMerge: (change: () => void) => {
      atMerge = change;
    },
    mergeFails: ({ merged }: { merged: boolean }) => {
      failing.add("merge");
      failedCallMerges = merged;
    },
  };
}
