import { describe, expect, it } from "vitest";
import {
  UNREADABLE,
  appImages,
  fakeFs,
  port,
} from "./workflow-permissions-support.js";
import { workflowProblems } from "./workflow-permissions.js";

const dir = "/repo/.github/workflows";
const overlay = "/repo/infra/environments/local/environment.yaml";
const wrapped = appImages().replace(
  "on:\n  workflow_call:",
  "on: [workflow_call,\n  pull_request_target]",
);

const withOverlay = (overlayText: string | null) => {
  const fake = fakeFs();
  const files: Record<string, string> = {
    [`${dir}/app-images.yml`]: wrapped,
    ...(overlayText === null ? {} : { [overlay]: overlayText }),
  };
  fake.readdir.mockImplementation(async (path) =>
    path === "/repo/infra/environments" ? ["local"] : ["app-images.yml"],
  );
  fake.exists.mockImplementation(async (path) => path in files);
  fake.readFile.mockImplementation(async (path) => files[path] ?? "");
  return fake;
};

const overlayWith = (flag: boolean) =>
  JSON.stringify({
    features: { "workflow-permissions-unreadable-on": flag },
  });
const WRAPPED_REFUSAL =
  "app-images.yml: job sign may sign or push only when workflow_call is the sole trigger, but app-images.yml runs on workflow_call, pull_request_target; keep only `on: workflow_call`";

describe("workflowProblems: the unreadable-on flag comes from the local overlay", () => {
  it("refuses the wrapped list when the local overlay turns the flag on", async () => {
    expect(
      await workflowProblems(port(withOverlay(overlayWith(true))), "/repo"),
    ).toEqual([UNREADABLE("app-images.yml", "on: [workflow_call,")]);
  });

  it("refuses the wrapped list by its triggers when the local overlay turns the flag off", async () => {
    expect(
      await workflowProblems(port(withOverlay(overlayWith(false))), "/repo"),
    ).toEqual([WRAPPED_REFUSAL]);
  });

  it("refuses the wrapped list by its triggers when the local overlay is missing", async () => {
    expect(await workflowProblems(port(withOverlay(null)), "/repo")).toEqual([
      WRAPPED_REFUSAL,
    ]);
  });
});
