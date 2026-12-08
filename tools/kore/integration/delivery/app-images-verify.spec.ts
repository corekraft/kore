import { expect, test } from "vitest";
import {
  base,
  digestLine,
  digests,
  identity,
  pushedBoth,
  resolvedBoth,
  signedBoth,
  signedBy,
  tag,
  tagsBoth,
} from "./app-images-verify-support.js";
import {
  breakDocker,
  calls,
  setup,
  type SetupOptions,
  useSandbox,
  verify,
} from "./app-images-verify-run-support.js";

useSandbox();

test("a failed sign job reads the completed sign job's log through the jobs API, because its own run's log is refused while it runs", () => {
  setup({ pushed: pushedBoth(), resolves: resolvedBoth() });
  const result = verify("failure");
  expect(result.status).toBe(0);
  expect(calls()).toContain(
    "gh api repos/corekraft/example-app-images/actions/jobs/11/logs --allow-escape-sequences",
  );
  expect(calls().filter((call) => call.startsWith("gh run view"))).toEqual([]);
});

test("a failed sign job passes only when each pushed digest resolves and cosign reports no signature", () => {
  setup({ pushed: pushedBoth(), resolves: resolvedBoth() });
  const result = verify("failure");
  expect(result.status).toBe(0);
  expect(result.stdout).toContain(
    `web: ${base}/web@${digests.web} has no signature`,
  );
  expect(result.stdout).toContain(
    `api: ${base}/api@${digests.api} has no signature`,
  );
  expect(calls()).toContain(
    `docker buildx imagetools inspect ${base}/web@${digests.web} --format {{.Manifest.Digest}}`,
  );
});

test("a failed sign job fails when the version tag resolves", () => {
  setup({
    pushed: pushedBoth(),
    resolves: [`${base}/web:${tag} ${digests.web}`],
  });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/resolves, but the sign job ended failure/);
  expect(result.stdout).not.toMatch(/has no signature/);
});

test("a failed sign job never says a digest has no signature when the registry does not have that digest", () => {
  setup({ pushed: pushedBoth() });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/does not have it/);
  expect(result.stdout).not.toMatch(/has no signature/);
});

test("a failed sign job never says a digest has no signature when cosign fails for another reason", () => {
  setup({
    pushed: pushedBoth(),
    resolves: resolvedBoth(),
    cosignBroken: [signedBy(`${base}/web@${digests.web}`, identity)],
  });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stdout).not.toMatch(/has no signature/);
  expect(result.stderr).toMatch(/cosign could not check/);
});

test("a failed sign job fails when cosign reports a signature that does not match the identity, because a signature then exists", () => {
  setup({
    pushed: pushedBoth(),
    resolves: resolvedBoth(),
    cosignMismatch: [`${base}/web@${digests.web}`],
  });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stdout).not.toMatch(/has no signature/);
  expect(result.stderr).toMatch(/cosign could not check/);
});

test("a failed sign job fails when a pushed digest is signed after all", () => {
  setup({
    pushed: pushedBoth(),
    resolves: resolvedBoth(),
    signed: [signedBy(`${base}/web@${digests.web}`, identity)],
  });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/is signed, but the sign job ended failure/);
});

test("a failed sign job fails when the build pushed no digest for an image, because no signature can be ruled out", () => {
  setup({ pushed: [digestLine("web", digests.web)], resolves: resolvedBoth() });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/pushed no digest for api/);
  expect(result.stdout).not.toMatch(/has no signature/);
});

test("a failed sign job fails when the build pushed no digest at all", () => {
  setup({ pushed: [] });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/pushed no digest for web/);
  expect(calls().filter((call) => call.startsWith("cosign"))).toEqual([]);
});

test("a failed sign job never reads the log of a skipped app-signed job, because a skipped job has no log to read", () => {
  setup({ pushed: pushedBoth(), resolves: resolvedBoth(), skippedJob: true });
  const result = verify("failure");
  expect(result.status).toBe(0);
  expect(calls()).not.toContain(
    "gh api repos/corekraft/example-app-images/actions/jobs/13/logs --allow-escape-sequences",
  );
});

test("a failed sign job fails when its log cannot be read, because the pushed digests are then unknown", () => {
  setup({ pushed: pushedBoth(), logUnreadable: true });
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/could not read the logs of run 7/);
});

test("a transient failure tells the person to run all jobs of the workflow run again, because a second run of the verify job reads the same sign log", () => {
  setup({ pushed: pushedBoth() });
  breakDocker(`${base}/web:${tag}`);
  const result = verify("failure");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(
    /Run all jobs of the workflow run again, only for a transient failure/,
  );
  expect(result.stderr).not.toMatch(/rerun of this job/);
});

test("a successful sign job fails when the version tag is missing", () => {
  setup({ pushed: pushedBoth() });
  const result = verify("success");
  expect(result.status).toBe(1);
  expect(result.stderr).toMatch(/the sign job succeeded but .* is missing/);
});

const notFixedByRerun: Array<[string, string, SetupOptions, RegExp]> = [
  ["a missing version tag", "success", { pushed: pushedBoth() }, /is missing/],
  [
    "a digest with no signature",
    "success",
    { pushed: pushedBoth(), resolves: tagsBoth },
    /has no valid signature/,
  ],
  [
    "a digest with no attestation",
    "success",
    {
      pushed: pushedBoth(),
      resolves: tagsBoth,
      signed: signedBoth,
      attestationMissing: [`${base}/web@${digests.web}`],
    },
    /has no urn:kore:eval-result:v1 attestation/,
  ],
  [
    "a pushed image with no digest",
    "failure",
    { pushed: [digestLine("web", digests.web)], resolves: resolvedBoth() },
    /pushed no digest for api/,
  ],
  [
    "a pushed digest the registry lacks",
    "failure",
    { pushed: pushedBoth() },
    /does not have it/,
  ],
];

test.each(notFixedByRerun)(
  "%s says a new kore commit is the fix, not a rerun, because a rerun keeps the pinned SHA",
  (_name, needs, options, message) => {
    setup(options);
    const result = verify(needs);
    expect(result.status).toBe(1);
    expect(result.stderr).toMatch(message);
    expect(result.stderr).toMatch(/new kore commit/);
    expect(result.stderr).not.toMatch(/rerun the workflow|then rerun/);
  },
);
