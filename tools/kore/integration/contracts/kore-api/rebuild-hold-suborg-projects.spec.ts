import assert from "node:assert/strict";
import { test } from "vitest";

import {
  composition,
  documents,
  render,
  renderStep,
  stepTemplate,
  suborg,
  suborgOn,
} from "../../platform/suborg-render-support.js";

const repoURL = "https://github.com/corekraft/kore.git";

const suborgDelivery: string[] = [
  ...suborgOn(false),
  "--set",
  "features.suborg-delivery-project=true",
  "--set-string",
  `suborgDelivery.repoURL=${repoURL}`,
];

const holdOn: string[] = ["--set", "maintenanceHold=true"];

const tenantApplications = [
  { name: "api-web", project: "api" },
  { name: "api-worker", project: "api" },
  { name: "api-a-longer-application-name", project: "api" },
];

interface SyncWindow {
  kind: string;
  applications: string[];
}

async function suborgProject(extra: string[] = []): Promise<string> {
  const step = stepTemplate(
    composition(render(...suborgDelivery, ...extra), "organization-local"),
    "compose-suborg-appproject",
  );
  const project = documents(await renderStep(step, suborg)).find((document) =>
    /^kind: AppProject$/m.test(document),
  );
  assert.ok(project, "the Organization step renders the suborg AppProject");
  return project;
}

function projectName(project: string): string {
  const name = /^metadata:\n  name: (\S+)$/m.exec(project);
  assert.ok(name, "the AppProject has a name");
  return name[1]!;
}

function syncWindows(project: string): SyncWindow[] {
  const windows: SyncWindow[] = [];
  let inWindows = false;
  let inApplications = false;
  for (const line of project.split("\n")) {
    if (line === "  syncWindows:") {
      inWindows = true;
      continue;
    }
    if (!inWindows) {
      continue;
    }
    if (/^ {0,2}\S/.test(line)) {
      break;
    }
    const kind = /^ {4}- kind: (\S+)$/.exec(line);
    if (kind) {
      windows.push({ kind: kind[1]!, applications: [] });
      inApplications = false;
      continue;
    }
    if (line === "      applications:") {
      inApplications = true;
      continue;
    }
    const application = /^ {8}- "([^"]*)"$/.exec(line);
    if (application && inApplications) {
      windows.at(-1)!.applications.push(application[1]!);
    }
  }
  return windows;
}

function covers(pattern: string, name: string): boolean {
  const source = pattern
    .split("*")
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join(".*");
  return new RegExp(`^${source}$`).test(name);
}

test.skip("Capability request: the suborg AppProject carries a deny window while the rebuild hold stands, behind maintenanceHold (https://github.com/corekraft/kore/issues/5302): with maintenanceHold on, the AppProject has a deny window", async () => {
  const denies = syncWindows(await suborgProject(holdOn)).filter(
    (window) => window.kind === "deny",
  );
  assert.ok(
    denies.length > 0,
    "the suborg AppProject has a deny window while the hold stands",
  );
});

test.skip("Capability request: the deny window covers every application of the suborg project while the rebuild hold stands, behind maintenanceHold (https://github.com/corekraft/kore/issues/5302): with maintenanceHold on, a deny window covers each tenant application of the project", async () => {
  const project = await suborgProject(holdOn);
  const denies = syncWindows(project).filter(
    (window) => window.kind === "deny",
  );
  for (const application of tenantApplications) {
    assert.equal(
      application.project,
      projectName(project),
      `${application.name} is an application of the suborg project`,
    );
    assert.ok(
      denies.some((window) =>
        window.applications.some((pattern) =>
          covers(pattern, application.name),
        ),
      ),
      `a deny window of the suborg project covers ${application.name}`,
    );
  }
});

test("with the rebuild hold off the suborg AppProject carries no sync window", async () => {
  const unset = await suborgProject();
  const off = await suborgProject(["--set", "maintenanceHold=false"]);
  assert.equal(syncWindows(unset).length, 0, "no hold, no window");
  assert.doesNotMatch(unset, /^  syncWindows:$/m);
  assert.equal(
    off,
    unset,
    "an explicit false renders exactly as an absent hold",
  );
});
