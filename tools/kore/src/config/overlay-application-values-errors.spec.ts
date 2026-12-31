import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, test, vi } from "vitest";
import {
  fakeCatalog,
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
  malformed,
} from "./config-support.js";
import { alertEmailErrors, alertEmailWarnings } from "./alert-email.js";
import { backupEndpointErrors } from "./backup-endpoint.js";
import { backupTargetErrors } from "./backup-target.js";
import { canaryProberImageErrors } from "./canary-prober-image.js";
import { componentGatedOff } from "./features.js";
import { exists } from "./files.js";
import { providerFlagErrors } from "./provider-flag-errors.js";
import { flagManifestErrors } from "./flag-manifest.js";
import { overlayErrors } from "./overlay-errors.js";
import { hostPortTableErrors } from "./overlay-port-table.js";

vi.mock("node:fs/promises", async (importOriginal) => ({
  ...(await importOriginal<typeof import("node:fs/promises")>()),
  readdir: vi.fn(),
}));
vi.mock("node:path");
vi.mock("./alert-email.js");
vi.mock("./backup-endpoint.js", () => ({ backupEndpointErrors: vi.fn() }));
vi.mock("./backup-target.js", () => ({ backupTargetErrors: vi.fn() }));
vi.mock("./canary-prober-image.js", () => ({
  canaryProberImageErrors: vi.fn(),
}));
vi.mock("./features.js");
vi.mock("./files.js");
vi.mock("./provider-flag-errors.js");
vi.mock("./flag-manifest.js", () => ({ flagManifestErrors: vi.fn() }));
vi.mock("./overlay-port-table.js", () => ({ hostPortTableErrors: vi.fn() }));

let absent = new Set<string>();

beforeEach(() => {
  absent = new Set();
  vi.mocked(join).mockImplementation((...parts: string[]) => parts.join("/"));
  vi.mocked(exists).mockImplementation(async (path) => !absent.has(path));
  vi.mocked(componentGatedOff).mockReturnValue(false);
  vi.mocked(alertEmailErrors).mockReturnValue([]);
  vi.mocked(alertEmailWarnings).mockReturnValue([]);
  vi.mocked(providerFlagErrors).mockReturnValue([]);
  vi.mocked(flagManifestErrors).mockReturnValue([]);
  vi.mocked(backupTargetErrors).mockReturnValue([]);
  vi.mocked(backupEndpointErrors).mockResolvedValue([]);
  vi.mocked(canaryProberImageErrors).mockReturnValue([]);
  vi.mocked(hostPortTableErrors).mockResolvedValue([]);
});

const repository = (
  components: ReturnType<typeof fakeComponent>[],
  environment = fakeEnvironment(),
) => fakeRepository({ environment, catalog: fakeCatalog(components) });

test("application values must use the name of a folder below apps/", async () => {
  vi.mocked(readdir).mockResolvedValue([
    { name: "grants", isDirectory: () => true },
  ] as never);
  const environment = fakeEnvironment({
    applicationValues: malformed<Record<string, string[]>>({
      ghost: ["env/ghost.yaml"],
    }),
  });
  expect(await overlayErrors(repository([], environment))).toEqual([
    "environment.applicationValues names unknown application ghost; use the name of a folder below apps/, or remove the entry",
  ]);
});

test("an application values entry with a missing file names its path and the fix", async () => {
  vi.mocked(readdir).mockResolvedValue([
    { name: "grants", isDirectory: () => true },
  ] as never);
  absent.add("/repo/infra/environments/local/values/grants.yaml");
  const environment = fakeEnvironment({
    applicationValues: {
      grants: ["infra/environments/local/values/grants.yaml"],
    },
  });
  expect(await overlayErrors(repository([], environment))).toEqual([
    "grants: environment application values file does not exist: infra/environments/local/values/grants.yaml; create the file, or remove the entry",
  ]);
});

test("application values that name a known application with an existing file pass", async () => {
  vi.mocked(readdir).mockResolvedValue([
    { name: "grants", isDirectory: () => true },
  ] as never);
  const environment = fakeEnvironment({
    applicationValues: {
      grants: ["infra/environments/local/values/grants.yaml"],
    },
  });
  expect(await overlayErrors(repository([], environment))).toEqual([]);
});
