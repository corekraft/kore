export const secretsApiEntry = "secrets-api";

export const madeUpDigest = `sha256:${"0".repeat(64)}`;

export interface ImageEntry {
  image: string;
  digest?: string | undefined;
  signer?: string | undefined;
}

export interface ImageLock {
  version: number;
  authorizedSigners: string[];
  entries: Record<string, ImageEntry>;
}

export type EntryChange = (entry: ImageEntry) => ImageEntry | undefined;

export const imageLockRules = {
  entry: "the lock holds a `secrets-api` entry",
  digest: "the `secrets-api` entry pins its image by a sha256 digest",
  noTag: "the `secrets-api` entry names its image with no tag",
  signer: "the `secrets-api` entry names a signer",
} as const;

const sha256Digest = /^sha256:[0-9a-f]{64}$/;

const namesTag = (image: string) =>
  (image.split("/").pop() ?? "").includes(":");

export function checkSecretsApiImageLock(lock: ImageLock): string[] {
  const entry: ImageEntry | undefined = lock.entries[secretsApiEntry];
  if (entry === undefined) {
    return [imageLockRules.entry];
  }
  const violations: string[] = [];
  if (!sha256Digest.test(entry.digest ?? "")) {
    violations.push(imageLockRules.digest);
  }
  if (namesTag(entry.image)) {
    violations.push(imageLockRules.noTag);
  }
  if (entry.signer === undefined || entry.signer === "") {
    violations.push(imageLockRules.signer);
  }
  return violations;
}

const referenceEntry: ImageEntry = {
  image: "registry.kore.local:30500/secrets-api",
  digest: madeUpDigest,
  signer: "local-kore-key",
};

const otherEntry: ImageEntry = {
  image: "registry.kore.local:30500/reference",
  digest: madeUpDigest,
  signer: "local-kore-key",
};

export function createImageLockStub(
  change: EntryChange = (entry) => entry,
): ImageLock {
  const entries: Record<string, ImageEntry> = { reference: otherEntry };
  const changed = change(referenceEntry);
  if (changed !== undefined) {
    entries[secretsApiEntry] = changed;
  }
  return { version: 1, authorizedSigners: ["local-kore-key"], entries };
}

export const brokenImageLockRules: ReadonlyArray<{
  description: string;
  change: EntryChange;
  breaks: string;
}> = [
  {
    description: "names only a tag, with no digest",
    change: ({ image, signer }) => ({ image: `${image}:0.1.0`, signer }),
    breaks: imageLockRules.digest,
  },
  {
    description: "has an empty digest",
    change: (entry) => ({ ...entry, digest: "" }),
    breaks: imageLockRules.digest,
  },
  {
    description: "has a digest that is not a sha256 of 64 hex characters",
    change: (entry) => ({ ...entry, digest: "sha256:0123" }),
    breaks: imageLockRules.digest,
  },
  {
    description: "names its image with a tag, beside its digest",
    change: ({ image, digest, signer }) => ({
      image: `${image}:0.1.0`,
      digest,
      signer,
    }),
    breaks: imageLockRules.noTag,
  },
  {
    description: "names no signer",
    change: ({ image, digest }) => ({ image, digest }),
    breaks: imageLockRules.signer,
  },
];
