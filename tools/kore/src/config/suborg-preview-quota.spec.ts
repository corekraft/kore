import { beforeEach, expect, test, vi } from "vitest";
import { cpuMillis, formatCpu, formatMemory, memoryMiB } from "./quantity.js";
import { previewQuotaErrors } from "./suborg-preview-quota.js";

vi.mock("./quantity.js");

const file = "infra/environments/local/organizations/api.json";

const record = (preview: unknown, quota: unknown = fullQuota) => ({
  apiVersion: "platform.kore.dev/v1alpha1",
  kind: "Organization",
  metadata: { name: "api" },
  spec: { tenant: "platform", parent: "platform", quota, preview },
});

const fullQuota = {
  requests: { cpu: "4", memory: "8Gi" },
  pods: 20,
  storage: "100Gi",
};

const fullPreview = {
  requests: { cpu: "1", memory: "2Gi" },
  pods: 5,
  storage: "10Gi",
};

beforeEach(() => {
  vi.clearAllMocks();
  const cpu: Record<string, number> = { "1": 1000, "4": 4000, "6": 6000 };
  const memory: Record<string, number> = {
    "2Gi": 2048,
    "8Gi": 8192,
    "10Gi": 10240,
    "100Gi": 102400,
    "200Gi": 204800,
  };
  vi.mocked(cpuMillis).mockImplementation((text) => cpu[text]);
  vi.mocked(memoryMiB).mockImplementation((text) => memory[text]);
  vi.mocked(formatCpu).mockImplementation((millis) =>
    millis % 1000 === 0 ? String(millis / 1000) : `${millis}m`,
  );
  vi.mocked(formatMemory).mockImplementation((mib) =>
    mib % 1024 === 0 ? `${mib / 1024}Gi` : `${mib}Mi`,
  );
});

test("a preview that fits the suborg quota in every dimension has no error", () => {
  expect(previewQuotaErrors(file, record(fullPreview))).toEqual([]);
});

test("a preview equal to the suborg quota fits", () => {
  expect(
    previewQuotaErrors(
      file,
      record({
        requests: { cpu: "4", memory: "8Gi" },
        pods: 20,
        storage: "100Gi",
      }),
    ),
  ).toEqual([]);
});

test("a preview over the suborg quota is refused, naming each dimension, its quota and the fix", () => {
  expect(
    previewQuotaErrors(
      file,
      record({
        requests: { cpu: "6", memory: "2Gi" },
        pods: 21,
        storage: "200Gi",
      }),
    ),
  ).toEqual([
    `${file}.spec.preview: the preview exceeds the quota of suborg api: cpu 6 requested, quota 4; pods 21 requested, quota 20; storage 200Gi requested, quota 100Gi; lower spec.preview or raise spec.quota`,
  ]);
});

test("a preview over the memory quota names memory alone", () => {
  expect(
    previewQuotaErrors(
      file,
      record({
        requests: { cpu: "1", memory: "10Gi" },
        pods: 5,
        storage: "10Gi",
      }),
    ),
  ).toEqual([
    `${file}.spec.preview: the preview exceeds the quota of suborg api: memory 10Gi requested, quota 8Gi; lower spec.preview or raise spec.quota`,
  ]);
});

test("a record with no preview has no preview error", () => {
  expect(previewQuotaErrors(file, record(undefined))).toEqual([]);
});

test("a preview whose quantities cannot be read is left to the claim's own shape error", () => {
  expect(
    previewQuotaErrors(file, record({ requests: { cpu: "lots" }, pods: 1 })),
  ).toEqual([]);
});

test("a manifest that is not an object has no preview error", () => {
  expect(previewQuotaErrors(file, "api")).toEqual([]);
});
