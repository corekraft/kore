import { beforeEach, expect, test, vi } from "vitest";
import {
  fakeCatalog,
  fakeComponent,
  fakeEnvironment,
  fakeRepository,
} from "./config-support.js";
import { alertEmailErrors } from "./alert-email.js";
import { backupEndpointErrors } from "./backup-endpoint.js";
import { backupTargetErrors } from "./backup-target.js";
import { canaryProberImageErrors } from "./canary-prober-image.js";
import { flagManifestErrors } from "./flag-manifest.js";
import { overlayErrors } from "./overlay-errors.js";
import { hostPortTableErrors } from "./overlay-port-table.js";
import { providerFlagErrors } from "./provider-flag-errors.js";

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

beforeEach(() => {
  vi.mocked(alertEmailErrors).mockReturnValue([]);
  vi.mocked(providerFlagErrors).mockReturnValue([]);
  vi.mocked(flagManifestErrors).mockReturnValue([]);
  vi.mocked(backupTargetErrors).mockReturnValue([]);
  vi.mocked(canaryProberImageErrors).mockReturnValue([]);
  vi.mocked(hostPortTableErrors).mockResolvedValue([]);
});

const repository = (
  components: ReturnType<typeof fakeComponent>[],
  environment = fakeEnvironment(),
) => fakeRepository({ environment, catalog: fakeCatalog(components) });

test("the run-time endpoint's errors are overlay errors, checked against the environment and reported with the rest", async () => {
  const environment = fakeEnvironment({ name: "vps", provider: "managed" });
  vi.mocked(backupEndpointErrors).mockResolvedValue([
    "flag database-backups is on in the vps overlay",
  ]);
  expect(await overlayErrors(repository([], environment))).toEqual([
    "flag database-backups is on in the vps overlay",
  ]);
  expect(backupEndpointErrors).toHaveBeenCalledWith(
    environment,
    process.env,
    expect.any(Function),
  );
});
