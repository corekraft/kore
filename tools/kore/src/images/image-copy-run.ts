import { CommandError, type Runner } from "../runtime/index.js";
import { derivedTags, ghcrHost, type Artifact } from "./image-copy-plan.js";
import { forwardAddress } from "./registry-name.js";

const copyTimeoutMs = 30 * 60 * 1000;
const issuer = "https://token.actions.githubusercontent.com";
const notFound = /MANIFEST_UNKNOWN|NAME_UNKNOWN|BLOB_UNKNOWN/;
const otherSigner =
  /no matching signatures|none of the expected identities matched/;

export interface ImageCopyResult {
  copied: string[];
  present: string[];
  verified: { reference: string; signer: string }[];
}

export interface CopySession {
  runner: Runner;
  env: NodeJS.ProcessEnv;
  caFile: string;
  signers: readonly string[];
}

interface Name {
  origin: string;
  path: string;
  digest?: string;
}

async function digestOf(
  session: CopySession,
  reference: string,
): Promise<string | undefined> {
  try {
    const { stdout } = await session.runner.run(
      "crane",
      ["digest", reference],
      {
        capture: true,
        env: session.env,
      },
    );
    return stdout.trim();
  } catch (error) {
    if (error instanceof CommandError && notFound.test(error.result.stderr)) {
      return undefined;
    }
    throw error;
  }
}

function namesOf(artifacts: readonly Artifact[]): Name[] {
  return artifacts.flatMap((artifact) => {
    const tags = derivedTags(artifact.digest);
    return [
      {
        origin: artifact.origin,
        path: `${artifact.repository}@${artifact.digest}`,
        digest: artifact.digest,
      },
      {
        origin: artifact.origin,
        path: `${artifact.repository}:${tags.signature}`,
      },
      {
        origin: artifact.origin,
        path: `${artifact.repository}:${tags.attestation}`,
      },
    ];
  });
}

async function sourceDigests(
  session: CopySession,
  names: readonly Name[],
): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  const missing: string[] = [];
  for (const name of names) {
    const source = `${ghcrHost}/${name.path}`;
    const answer = await digestOf(session, source);
    if (answer === undefined) {
      missing.push(`  ${name.origin}: ${source} is not in GHCR`);
    } else if (name.digest !== undefined && answer !== name.digest) {
      throw new Error(
        `${source} (${name.origin}) answered ${answer}, not the digest the record names, ${name.digest}. To fix: correct the record's digest, or investigate the GHCR package before rerunning.`,
      );
    } else {
      found.set(name.path, answer);
    }
  }
  if (missing.length > 0) {
    throw new Error(
      [
        "GHCR no longer has what the records name, so nothing was copied:",
        ...missing,
        "To fix: restore the package in GHCR, or remove the digest from the release record, then rerun the copy.",
      ].join("\n"),
    );
  }
  return found;
}

async function copyNames(
  session: CopySession,
  names: readonly Name[],
  sources: ReadonlyMap<string, string>,
): Promise<Pick<ImageCopyResult, "copied" | "present">> {
  const copied: string[] = [];
  const present: string[] = [];
  for (const name of names) {
    const destination = `${forwardAddress}/${name.path}`;
    if ((await digestOf(session, destination)) === sources.get(name.path)) {
      present.push(destination);
      continue;
    }
    await session.runner.run(
      "crane",
      ["copy", `${ghcrHost}/${name.path}`, destination],
      { capture: true, env: session.env, timeoutMs: copyTimeoutMs },
    );
    copied.push(destination);
  }
  return { copied, present };
}

async function verifiedBy(
  session: CopySession,
  reference: string,
  origin: string,
): Promise<string> {
  for (const signer of session.signers) {
    try {
      await session.runner.run(
        "cosign",
        [
          "verify",
          "--registry-cacert",
          session.caFile,
          "--certificate-identity",
          signer,
          "--certificate-oidc-issuer",
          issuer,
          reference,
        ],
        { capture: true, env: session.env },
      );
      return signer;
    } catch (error) {
      if (!(error instanceof CommandError)) {
        throw error;
      }
      if (!otherSigner.test(error.result.stderr)) {
        throw new Error(
          `${origin}: cosign could not verify ${reference} for ${signer}: ${error.result.stderr.trim()}. To fix: check the registry forward, CA or Sigstore access that the message above names, then rerun the copy.`,
        );
      }
    }
  }
  throw new Error(
    `${origin}: no trusted signer verifies ${reference}. To fix: check the image policy's trusted subjects for the environment, or re-sign or re-publish the digest, then rerun the copy.`,
  );
}

async function verifyCopies(
  session: CopySession,
  artifacts: readonly Artifact[],
  sources: ReadonlyMap<string, string>,
): Promise<ImageCopyResult["verified"]> {
  const verified: ImageCopyResult["verified"] = [];
  for (const artifact of artifacts) {
    const reference = `${forwardAddress}/${artifact.repository}@${artifact.digest}`;
    const after = await digestOf(session, reference);
    if (after !== artifact.digest) {
      throw new Error(
        `${reference} answered ${after ?? "nothing"} after the copy, not ${artifact.digest}. To fix: delete the reference in the vps registry, then rerun the copy.`,
      );
    }
    const tags = derivedTags(artifact.digest);
    for (const tag of [tags.signature, tags.attestation]) {
      const tagged = `${artifact.repository}:${tag}`;
      const answered = await digestOf(session, `${forwardAddress}/${tagged}`);
      const expected = sources.get(tagged);
      if (answered !== expected) {
        throw new Error(
          `${forwardAddress}/${tagged} answered ${answered ?? "nothing"} after the copy, not ${expected ?? "nothing"}. To fix: delete the reference in the vps registry, then rerun the copy.`,
        );
      }
    }
    const signer = await verifiedBy(session, reference, artifact.origin);
    verified.push({ reference, signer });
  }
  return verified;
}

export async function copyAndVerify(
  session: CopySession,
  artifacts: readonly Artifact[],
): Promise<ImageCopyResult> {
  const names = namesOf(artifacts);
  const sources = await sourceDigests(session, names);
  const { copied, present } = await copyNames(session, names, sources);
  const verified = await verifyCopies(session, artifacts, sources);
  return { copied, present, verified };
}
