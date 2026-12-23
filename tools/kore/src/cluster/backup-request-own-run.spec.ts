import { expect, test } from "vitest";
import {
  type BackupRequestObject,
  isOwnRun,
  requestLabel,
  requestUIDLabel,
  runLabel,
} from "./backup-request.js";
import type { JobSummary } from "./backup-request.js";

const namespace = "auth--nonprod";
const name = "auth-backup";

function requestWith(uid: string | undefined): BackupRequestObject {
  return { metadata: { name, namespace, uid } };
}

function jobWith(labels: Record<string, string>): JobSummary {
  return {
    metadata: { name: "kore-backup-daily-request-auth--nonprod", labels },
  };
}

const labelsOf = (uid: string | undefined) => ({
  [runLabel]: namespace,
  [requestLabel]: name,
  ...(uid === undefined ? {} : { [requestUIDLabel]: uid }),
});

test("a Job carrying this request's name, namespace and uid is its run", () => {
  expect(isOwnRun(requestWith("uid-now"), jobWith(labelsOf("uid-now")))).toBe(
    true,
  );
});

test("a Job of an earlier request object with the same name is not this request's run", () => {
  expect(
    isOwnRun(requestWith("uid-now"), jobWith(labelsOf("uid-before"))),
  ).toBe(false);
});

test("a request with no uid owns no Job, not even one that also has no uid label", () => {
  expect(isOwnRun(requestWith(undefined), jobWith(labelsOf(undefined)))).toBe(
    false,
  );
});

test("a request with no uid owns no Job that carries a uid", () => {
  expect(isOwnRun(requestWith(undefined), jobWith(labelsOf("uid-now")))).toBe(
    false,
  );
});
