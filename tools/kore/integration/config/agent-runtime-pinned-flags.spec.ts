import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, test } from "vitest";
import { findRoot } from "../../src/config/index.js";
import {
  approvedAgentRuntimeImages,
  approvedImagesPath,
  checkDigestAllowed,
  checkFlagDeclared,
  checkPinHasEntry,
  findFlagFiles,
  findPins,
  flagNamesOf,
  imageFlagsPath,
  namedExceptions,
  readImageFlags,
  specPath,
} from "./agent-runtime-image-flags-support.js";
import {
  approvedPublishShort,
  commitForShort,
  flagsAtCommit,
} from "./agent-runtime-image-flags-git-support.js";

test("each pinned digest has an entry, and an unapproved digest is refused unless it is a named exception", async () => {
  const root = await findRoot();
  const entries = await readImageFlags(root);
  const entriesByDigest = new Map(
    entries.map((entry) => [entry.digest, entry]),
  );
  const pins = await findPins(root);
  const approved = await approvedAgentRuntimeImages(root);
  for (const pin of pins) {
    checkPinHasEntry(pin, entriesByDigest);
    checkDigestAllowed(pin.file, pin.digest, approved, namedExceptions);
  }
  for (const flagFile of await findFlagFiles(root)) {
    const environment =
      /^infra\/environments\/([^/]+)\/flags\/agent-runtime\.json$/.exec(
        flagFile,
      )?.[1];
    if (environment === undefined) {
      continue;
    }
    const environmentPins = pins.filter((pin) =>
      pin.file.startsWith(`infra/environments/${environment}/values/`),
    );
    const flagNames = flagNamesOf(
      flagFile,
      await readFile(join(root, flagFile), "utf8"),
    );
    for (const pin of environmentPins) {
      const entry = checkPinHasEntry(pin, entriesByDigest);
      for (const flagName of flagNames) {
        checkFlagDeclared(flagFile, flagName, pin.digest, entry.flagNames);
      }
    }
  }
  expect(namedExceptions).toContainEqual({
    digest:
      "sha256:0e539ed037fe6a4cedaa5d70506a0d3e1a2b8092336a4d9fbfaa115dd45d8816",
    reason:
      "kore-local pin, not in the approved list; commit read from the tags with crane digest",
  });

  const missingFile = "infra/environments/example/values/agent-runtime.yaml";
  const missingDigest = `sha256:${"1".repeat(64)}`;
  expect(() =>
    checkPinHasEntry({ file: missingFile, digest: missingDigest }, new Map()),
  ).toThrow(
    `${missingFile} pins ${missingDigest}, which has no entry in ${imageFlagsPath}. To fix: add an entry for ${missingDigest} to ${imageFlagsPath} with digest, commit, source and flagNames.`,
  );

  const unapprovedFile = "infra/environments/example/values/agent-runtime.yaml";
  const unapprovedDigest = `sha256:${"2".repeat(64)}`;
  expect(() =>
    checkDigestAllowed(unapprovedFile, unapprovedDigest, new Map(), []),
  ).toThrow(
    `${unapprovedFile} pins ${unapprovedDigest}, which is not in ${approvedImagesPath} and is not a named exception. To fix: approve the image in ${approvedImagesPath}, or add the digest and its reason to the named exceptions in ${specPath}.`,
  );
});

test("each entry lists the flags of its commit, and an approved digest has its publish commit", async () => {
  const root = await findRoot();
  const entries = await readImageFlags(root);
  const approved = await approvedAgentRuntimeImages(root);
  for (const entry of entries) {
    expect(entry.source).toMatch(/\S/);
    const names = flagsAtCommit(root, entry.commit);
    expect(entry.flagNames).toEqual(names);
    const image = approved.get(entry.digest);
    if (image !== undefined) {
      const short = approvedPublishShort(image, entry.digest);
      expect(commitForShort(root, short, entry.digest)).toBe(entry.commit);
    }
  }

  const flagFile = "infra/environments/example/flags/agent-runtime.json";
  const flagName = "agent-runtime.example-flag";
  const digest = `sha256:${"3".repeat(64)}`;
  expect(() => checkFlagDeclared(flagFile, flagName, digest, [])).toThrow(
    `${flagFile} names the flag ${flagName}, which the pinned image ${digest} does not declare. To fix: take ${flagName} out of ${flagFile}, or pin an image that declares it.`,
  );
});
