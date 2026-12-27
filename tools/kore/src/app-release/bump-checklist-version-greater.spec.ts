import { expect, test, vi } from "vitest";
import {
  checkVersionGreater,
  type DeployedRecord,
} from "./bump-checklist-version-greater.js";

const service = "leads";

function mainRecord(record: DeployedRecord | undefined) {
  return { deployedRecord: vi.fn(async () => record) };
}

const digest = `sha256:${"a".repeat(64)}`;

test("version-greater passes a first bump when the service has no record on main", async () => {
  expect(
    await checkVersionGreater("v1.0.0", service, mainRecord(undefined)),
  ).toEqual({ item: "version-greater", verdict: "pass" });
});

test("version-greater passes a first bump when the record on main has no prior digest", async () => {
  expect(await checkVersionGreater("v1.0.0", service, mainRecord({}))).toEqual({
    item: "version-greater",
    verdict: "pass",
  });
});

test("version-greater passes when the candidate version is greater than the version on main, comparing numbers and not text", async () => {
  expect(
    await checkVersionGreater(
      "v1.10.0",
      service,
      mainRecord({ digest, version: "v1.9.3" }),
    ),
  ).toEqual({ item: "version-greater", verdict: "pass" });
});

test("version-greater keeps the pull request open and names the item when the candidate version equals the version on main", async () => {
  expect(
    await checkVersionGreater(
      "v1.2.3",
      service,
      mainRecord({ digest, version: "v1.2.3" }),
    ),
  ).toMatchObject({
    item: "version-greater",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("v1.2.3"),
  });
});

test("version-greater keeps the pull request open and names the item when the candidate version is lower than the version on main", async () => {
  expect(
    await checkVersionGreater(
      "v1.2.2",
      service,
      mainRecord({ digest, version: "v1.2.3" }),
    ),
  ).toMatchObject({
    item: "version-greater",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("v1.2.2"),
  });
});

test("version-greater keeps the pull request open and names the item when the record on main has a digest but no version", async () => {
  expect(
    await checkVersionGreater("v1.2.4", service, mainRecord({ digest })),
  ).toMatchObject({
    item: "version-greater",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("no version"),
  });
});

test("version-greater keeps the pull request open and names the item when the version on main is not in the form vX.Y.Z", async () => {
  expect(
    await checkVersionGreater(
      "v1.2.4",
      service,
      mainRecord({ digest, version: "1.2.3" }),
    ),
  ).toMatchObject({
    item: "version-greater",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("1.2.3"),
  });
});

test("version-greater keeps the pull request open and names the item when the candidate version is not in the form vX.Y.Z", async () => {
  expect(
    await checkVersionGreater("1.2.4", service, mainRecord(undefined)),
  ).toMatchObject({
    item: "version-greater",
    verdict: "fail",
    pullRequest: "open",
    reason: expect.stringContaining("1.2.4"),
  });
});

test("version-greater reads the deployed record of the named service through the port", async () => {
  const port = mainRecord(undefined);
  await checkVersionGreater("v1.0.0", service, port);
  expect(port.deployedRecord).toHaveBeenCalledWith(service);
});
