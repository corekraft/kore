import { expect, test, vi } from "vitest";
import { specFileErrors } from "./app-record-rules.js";
import { serviceSloErrors } from "./service-slo.js";

vi.mock("./database-backup.js", () => ({
  databaseBackupErrors: vi.fn(() => []),
}));
vi.mock("./external-gateway-data.js", () => ({
  externalDataErrors: vi.fn(() => []),
}));
vi.mock("./platform-claims.js", () => ({
  serviceNameErrors: vi.fn(() => []),
}));
vi.mock("./schema-subset.js", () => ({
  schemaErrors: vi.fn(() => []),
}));
vi.mock("./service-slo.js", () => ({
  serviceSloErrors: vi.fn(() => []),
}));

const file = "infra/environments/local/services/leads.json";
const manifest = {
  metadata: { name: "leads" },
  spec: { components: { frontend: {} } },
};

test("a spec file's SLO is checked with its own record and file name", () => {
  specFileErrors({ file, stem: "leads", manifest, xrdSpec: {} });
  expect(vi.mocked(serviceSloErrors)).toHaveBeenCalledWith({ file, manifest });
});

test("an SLO error found by the SLO check is a spec file error", () => {
  vi.mocked(serviceSloErrors).mockReturnValueOnce([`${file}: SLO error`]);
  expect(
    specFileErrors({ file, stem: "leads", manifest, xrdSpec: {} }),
  ).toStrictEqual([`${file}: SLO error`]);
});
