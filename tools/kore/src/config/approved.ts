import { managedMirrorErrors, postgresqlImageMirrorErrors } from "./mirror.js";
import { evidenceErrors, seedErrors } from "./seeds.js";
import type { ApprovedNextImage, Repository, SeedEvidence } from "./types.js";

const digest = /@sha256:[0-9a-f]{64}$/;

export interface ApprovedEntry {
  name: string;
  image: string;
  evidence: SeedEvidence;
  seed: boolean;
}

export function approvedImageList(repository: Repository): ApprovedEntry[] {
  return [
    ...repository.seeds.seeds.map((seed) => ({
      name: seed.catalogImage,
      image: seed.image,
      evidence: seed.evidence,
      seed: true,
    })),
    ...repository.approved.images.map((approved) => ({
      name: approved.name,
      image: approved.image,
      evidence: approved.evidence,
      seed: false,
    })),
  ];
}

function duplicates(values: string[]): Set<string> {
  return new Set(values.filter((value, i) => values.indexOf(value) !== i));
}

function digestOf(image: string | undefined): string | undefined {
  return image?.split("@")[1];
}

function repositoryOf(image: string): string {
  const name = image.split("@")[0] ?? "";
  const tagColon = name.indexOf(":", name.lastIndexOf("/") + 1);
  return tagColon === -1 ? name : name.slice(0, tagColon);
}

function nextSourceErrors(
  label: string,
  image: string,
  next: Partial<ApprovedNextImage>,
): string[] {
  const unsigned =
    next.evidence?.provenance !== undefined &&
    next.evidence.provenance.signed !== true;
  const otherRepository =
    next.image !== undefined &&
    repositoryOf(next.image) !== repositoryOf(image);
  return [
    ...(unsigned
      ? [
          `next image ${next.image} of ${label}: provenance must be signed: true; the mirror copies only a signed next image`,
        ]
      : []),
    ...(otherRepository
      ? [
          `${label}: next image ${next.image} must come from the repository of ${image}; a next digest is a newer copy`,
        ]
      : []),
  ];
}

function nextErrors(
  label: string,
  image: string,
  next: Partial<ApprovedNextImage> | null | undefined,
  digests: string[],
): string[] {
  if (next === undefined) {
    return [];
  }
  const nextDigest = digestOf(next?.image);
  return [
    ...evidenceErrors(`next image ${next?.image} of ${label}`, next?.evidence),
    ...nextSourceErrors(label, image, next ?? {}),
    ...(digest.test(next?.image ?? "")
      ? []
      : [`${label}: next image must be pinned tag@sha256:<digest>`]),
    ...(nextDigest !== undefined &&
    digests.filter((value) => value === nextDigest).length > 1
      ? [
          `${label}: next image ${next?.image} repeats a digest that is already approved or next; each digest appears once`,
        ]
      : []),
  ];
}

function approvedErrors(repository: Repository): string[] {
  const images = repository.approved?.images;
  if (!Array.isArray(images)) {
    return [
      "approved.images must be a list (infra/catalog/approved-images.yaml): record every platform image the mirror may copy",
    ];
  }
  const components = new Set(
    (repository.catalog.components ?? []).map((c) => c.name),
  );
  const listed = approvedImageList(repository);
  const repeatedNames = duplicates(listed.map((entry) => entry.name));
  const repeatedImages = duplicates(listed.map((entry) => entry.image));
  const digests = [
    ...listed.flatMap((entry) => digestOf(entry.image) ?? []),
    ...images.flatMap((entry) => digestOf(entry.next?.image) ?? []),
  ];
  return images.flatMap((entry) => {
    const label = `approved image ${entry.image}`;
    return [
      ...evidenceErrors(label, entry.evidence),
      ...nextErrors(label, entry.image, entry.next, digests),
      ...(digest.test(entry.image ?? "")
        ? []
        : [`${label}: image must be pinned tag@sha256:<digest>`]),
      ...(typeof entry.name === "string" && entry.name.trim() !== ""
        ? []
        : [`${label}: name is required (the mirror path)`]),
      ...(components.has(entry.component)
        ? []
        : [
            `${label}: unknown component ${entry.component}; use a name from infra/catalog/components.yaml`,
          ]),
      ...(repeatedNames.has(entry.name)
        ? [
            `${label}: duplicate mirror name ${entry.name}; names are unique across seeds and approved images`,
          ]
        : []),
      ...(repeatedImages.has(entry.image)
        ? [`${label}: duplicate image; approve each image once`]
        : []),
    ];
  });
}

export async function imageListErrors(
  repository: Repository,
): Promise<string[]> {
  return [
    ...(await seedErrors(repository)),
    ...approvedErrors(repository),
    ...postgresqlImageMirrorErrors(repository.environment),
    ...(Array.isArray(repository.approved?.images)
      ? await managedMirrorErrors(repository, approvedImageList(repository))
      : []),
  ];
}
