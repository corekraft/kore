import { beforeEach, expect, test, vi } from "vitest";
import { localAppSubjects } from "./app-signers.js";
import {
  localAppAdmissionErrors,
  localAppAdmissionFlag,
} from "./local-app-admission.js";
import type { Repository } from "./types.js";

vi.mock("./app-signers.js", () => ({
  localEnvironment: "local",
  localAppSubjects: vi.fn(),
}));

const listed =
  "https://github.com/corekraft/kore/.github/workflows/app-images.yml@808fdaeb29f14b7be94277515a847cb2681371bc";

const koreLocal = {
  name: "local",
  provider: "k3d",
  k3d: { clusterName: "kore-local" },
};

const managed = (name: string) => ({ name, provider: "managed" });

function repository(
  environment: Record<string, unknown>,
  features: Record<string, boolean> = {},
): Repository {
  return { environment: { ...environment, features } } as unknown as Repository;
}

const onlyLocal = (environment: Record<string, unknown>) =>
  repository(environment, { [localAppAdmissionFlag]: true });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(localAppSubjects).mockReturnValue([listed]);
});

test("with local-app-admission off, the admission check names nothing in any environment", () => {
  expect(localAppAdmissionErrors(repository(koreLocal))).toEqual([]);
  expect(localAppAdmissionErrors(repository(managed("nonprod")))).toEqual([]);
});

test("accepts the flag on in kore-local, with the app images subject listed in appSigners", () => {
  expect(localAppAdmissionErrors(onlyLocal(koreLocal))).toEqual([]);
});

test("refuses the flag in kore-nonprod and kore-prod, and names the overlay to change", () => {
  for (const name of ["nonprod", "prod"]) {
    expect(localAppAdmissionErrors(onlyLocal(managed(name)))).toEqual([
      `environment ${name} turns on local-app-admission, which only the kore-local cluster reads (environment local, k3d cluster kore-local); turn local-app-admission off in the ${name} environment overlay`,
    ]);
  }
});

test("refuses the flag in vps and managed-example, the other clusters", () => {
  for (const name of ["vps", "managed-example"]) {
    expect(localAppAdmissionErrors(onlyLocal(managed(name)))).toEqual([
      `environment ${name} turns on local-app-admission, which only the kore-local cluster reads (environment local, k3d cluster kore-local); turn local-app-admission off in the ${name} environment overlay`,
    ]);
  }
});

test("refuses the flag in a local k3d cluster of another name", () => {
  expect(
    localAppAdmissionErrors(
      onlyLocal({
        name: "local",
        provider: "k3d",
        k3d: { clusterName: "kore-other" },
      }),
    ),
  ).toEqual([
    "environment local turns on local-app-admission, which only the kore-local cluster reads (environment local, k3d cluster kore-local); turn local-app-admission off in the local environment overlay",
  ]);
});

test("refuses the flag in kore-local when appSigners lists no app subject, and names the list to fill", () => {
  vi.mocked(localAppSubjects).mockReturnValue([]);
  expect(localAppAdmissionErrors(onlyLocal(koreLocal))).toEqual([
    "local-app-admission needs appSigners.trust.subjects in the local image-policy values, naming the app images workflow at its exact commit; add the subject, or turn local-app-admission off",
  ]);
});

test("refuses the flag in kore-local while agent-runtime-service is on, since both rules admit the agent-runtime images", () => {
  const both = repository(koreLocal, {
    [localAppAdmissionFlag]: true,
    "agent-runtime-service": true,
  });
  expect(localAppAdmissionErrors(both)).toEqual([
    "local-app-admission and agent-runtime-service both admit ghcr.io/corekraft/agent-runtime/**; turn one of them off in the local environment overlay",
  ]);
});
