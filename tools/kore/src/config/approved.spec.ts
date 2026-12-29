import { beforeEach, expect, test, vi } from "vitest";
import { approvedImageList, imageListErrors } from "./approved.js";
import { managedMirrorErrors, postgresqlImageMirrorErrors } from "./mirror.js";
import { evidenceErrors, seedErrors } from "./seeds.js";
import type { Repository, SeedEvidence } from "./types.js";
import {
  fakeApproved,
  fakeCatalog,
  fakeComponent,
  fakeRepository,
  fakeSeeds,
} from "./config-support.js";

vi.mock("./mirror.js");
vi.mock("./seeds.js");

const digest = `@sha256:${"a".repeat(64)}`;
const evidence = {
  provenance: { signed: true, issuer: "release-issuer", identity: "release" },
} as SeedEvidence;
const unsigned = { provenance: { signed: false } } as SeedEvidence;
const notAList =
  "approved.images must be a list (infra/catalog/approved-images.yaml): record every platform image the mirror may copy";

function seed(catalogImage: string, image: string) {
  return { catalogImage, image, evidence };
}

function approved(name: string, image: string, component = "kore-registry") {
  return { name, image, component, evidence };
}

function repositoryWith(
  seeds: unknown[],
  images: unknown,
  components = ["kore-registry", "kore-ui"],
): Repository {
  return fakeRepository({
    seeds: fakeSeeds(seeds),
    approved: fakeApproved(images),
    catalog: fakeCatalog(components.map((name) => fakeComponent({ name }))),
  });
}

beforeEach(() => {
  vi.mocked(seedErrors).mockResolvedValue([]);
  vi.mocked(managedMirrorErrors).mockResolvedValue([]);
  vi.mocked(postgresqlImageMirrorErrors).mockReturnValue([]);
  vi.mocked(evidenceErrors).mockReturnValue([]);
});

test("a PostgreSQL mirror flag that names no platformMirror is reported with the other problems of the list", async () => {
  vi.mocked(postgresqlImageMirrorErrors).mockReturnValue([
    "postgresql flag problem",
  ]);
  const repository = repositoryWith([], []);
  expect(await imageListErrors(repository)).toEqual([
    "postgresql flag problem",
  ]);
  expect(vi.mocked(postgresqlImageMirrorErrors).mock.calls).toEqual([
    [repository.environment],
  ]);
});

test("the approved list is the seeds first, then the approved images that are not seeds, each flagged", () => {
  const repository = repositoryWith(
    [seed("kore-registry", `registry:2${digest}`)],
    [approved("kore-ui", `ui:1${digest}`, "kore-ui")],
  );
  expect(approvedImageList(repository)).toEqual([
    {
      name: "kore-registry",
      image: `registry:2${digest}`,
      evidence,
      seed: true,
    },
    { name: "kore-ui", image: `ui:1${digest}`, evidence, seed: false },
  ]);
});

test("an approved list with no seeds and no images is empty", () => {
  expect(approvedImageList(repositoryWith([], []))).toEqual([]);
});

test("the full check runs the seed check, then the approved check, then the mirror check on the whole list", async () => {
  vi.mocked(seedErrors).mockResolvedValue(["seed problem"]);
  vi.mocked(managedMirrorErrors).mockResolvedValue(["mirror problem"]);
  const repository = repositoryWith(
    [seed("kore-registry", `registry:2${digest}`)],
    [approved("kore-ui", `ui:1${digest}`, "kore-ui")],
  );
  expect(await imageListErrors(repository)).toEqual([
    "seed problem",
    "mirror problem",
  ]);
  expect(vi.mocked(seedErrors).mock.calls).toEqual([[repository]]);
  expect(vi.mocked(managedMirrorErrors).mock.calls).toEqual([
    [repository, approvedImageList(repository)],
  ]);
});

test("an approved list that is not a list is reported, and the mirror check is skipped", async () => {
  vi.mocked(seedErrors).mockResolvedValue(["seed problem"]);
  const repository = repositoryWith([], null);
  expect(await imageListErrors(repository)).toEqual(["seed problem", notAList]);
  expect(vi.mocked(managedMirrorErrors).mock.calls).toEqual([]);
});

test("an approved image without a pinned digest is rejected naming the image", async () => {
  const repository = repositoryWith([], [approved("kore-ui", "ui:1.0")]);
  expect(await imageListErrors(repository)).toEqual([
    "approved image ui:1.0: image must be pinned tag@sha256:<digest>",
  ]);
});

test("an approved image without a name is rejected, because the name is its mirror path", async () => {
  const repository = repositoryWith(
    [],
    [approved("  ", `ui:1${digest}`, "kore-ui")],
  );
  expect(await imageListErrors(repository)).toEqual([
    `approved image ui:1${digest}: name is required (the mirror path)`,
  ]);
});

test("an approved image naming a component the catalog does not declare is rejected with the catalog to use", async () => {
  const repository = repositoryWith(
    [],
    [approved("kore-ui", `ui:1${digest}`, "kore-missing")],
  );
  expect(await imageListErrors(repository)).toEqual([
    `approved image ui:1${digest}: unknown component kore-missing; use a name from infra/catalog/components.yaml`,
  ]);
});

test("an approved image whose mirror name a seed already uses is rejected", async () => {
  const repository = repositoryWith(
    [seed("kore-registry", `registry:2${digest}`)],
    [approved("kore-registry", `ui:1${digest}`)],
  );
  expect(await imageListErrors(repository)).toEqual([
    `approved image ui:1${digest}: duplicate mirror name kore-registry; names are unique across seeds and approved images`,
  ]);
});

test("the same image approved twice is rejected on each entry", async () => {
  const repository = repositoryWith(
    [],
    [
      approved("kore-ui", `ui:1${digest}`),
      approved("kore-ui-copy", `ui:1${digest}`),
    ],
  );
  expect(await imageListErrors(repository)).toEqual([
    `approved image ui:1${digest}: duplicate image; approve each image once`,
    `approved image ui:1${digest}: duplicate image; approve each image once`,
  ]);
});

test("evidence problems are reported under the image's own label, from the seeds unit's evidence check", async () => {
  vi.mocked(evidenceErrors).mockReturnValue(["evidence is missing"]);
  const repository = repositoryWith([], [approved("kore-ui", `ui:1${digest}`)]);
  expect(await imageListErrors(repository)).toEqual(["evidence is missing"]);
  expect(vi.mocked(evidenceErrors).mock.calls).toEqual([
    [`approved image ui:1${digest}`, evidence],
  ]);
});

const nextDigest = `@sha256:${"b".repeat(64)}`;

function withNext(entry: object, next: object) {
  return { ...entry, next };
}

test("an approved image with a valid next digest passes", async () => {
  const repository = repositoryWith(
    [],
    [
      withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), {
        image: `ui:2${nextDigest}`,
        evidence,
      }),
    ],
  );
  expect(await imageListErrors(repository)).toEqual([]);
});

test("a next image without a pinned digest is rejected under the approved image it belongs to", async () => {
  const repository = repositoryWith(
    [],
    [
      withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), {
        image: "ui:2",
        evidence,
      }),
    ],
  );
  expect(await imageListErrors(repository)).toEqual([
    `approved image ui:1${digest}: next image must be pinned tag@sha256:<digest>`,
  ]);
});

test("a next digest equal to the approved digest of its own image is rejected", async () => {
  const repository = repositoryWith(
    [],
    [
      withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), {
        image: `ui:2${digest}`,
        evidence,
      }),
    ],
  );
  expect(await imageListErrors(repository)).toEqual([
    `approved image ui:1${digest}: next image ui:2${digest} repeats a digest that is already approved or next; each digest appears once`,
  ]);
});

test("a next digest equal to another entry's approved digest is rejected on the entry that holds it", async () => {
  const repository = repositoryWith(
    [],
    [
      withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), {
        image: `ui:3${nextDigest}`,
        evidence,
      }),
      approved("kore-registry", `registry:2${nextDigest}`),
    ],
  );
  expect(await imageListErrors(repository)).toEqual([
    `approved image ui:1${digest}: next image ui:3${nextDigest} repeats a digest that is already approved or next; each digest appears once`,
  ]);
});

test("a next digest equal to another entry's next digest is rejected on each entry that holds it", async () => {
  const repository = repositoryWith(
    [],
    [
      withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), {
        image: `ui:3${nextDigest}`,
        evidence,
      }),
      withNext(approved("kore-registry", `registry:2${digest}`), {
        image: `registry:3${nextDigest}`,
        evidence,
      }),
    ],
  );
  expect(await imageListErrors(repository)).toEqual([
    `approved image ui:1${digest}: next image ui:3${nextDigest} repeats a digest that is already approved or next; each digest appears once`,
    `approved image registry:2${digest}: next image registry:3${nextDigest} repeats a digest that is already approved or next; each digest appears once`,
  ]);
});

test("a next image with no evidence is refused, under the label of that next image", async () => {
  vi.mocked(evidenceErrors).mockImplementation((label, value) =>
    value === undefined ? [`${label}: evidence is missing`] : [],
  );
  const repository = repositoryWith(
    [],
    [
      withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), {
        image: `ui:2${nextDigest}`,
      }),
    ],
  );
  expect(await imageListErrors(repository)).toEqual([
    `next image ui:2${nextDigest} of approved image ui:1${digest}: evidence is missing`,
  ]);
});

test("the next digest goes through the same evidence check as the approved digest, under its own label", async () => {
  const nextEvidence = { ...evidence, source: "next-source" };
  const repository = repositoryWith(
    [],
    [
      withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), {
        image: `ui:2${nextDigest}`,
        evidence: nextEvidence,
      }),
    ],
  );
  expect(await imageListErrors(repository)).toEqual([]);
  expect(vi.mocked(evidenceErrors).mock.calls).toEqual([
    [`approved image ui:1${digest}`, evidence],
    [
      `next image ui:2${nextDigest} of approved image ui:1${digest}`,
      nextEvidence,
    ],
  ]);
});

test("a next image from another repository than its approved image is refused", async () => {
  const next = { image: `registry:2${nextDigest}`, evidence };
  const entry = withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), next);
  expect(await imageListErrors(repositoryWith([], [entry]))).toEqual([
    `approved image ui:1${digest}: next image registry:2${nextDigest} must come from the repository of ui:1${digest}; a next digest is a newer copy`,
  ]);
});

test("a next image whose provenance is not signed is refused", async () => {
  const next = { image: `ui:2${nextDigest}`, evidence: unsigned };
  const entry = withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), next);
  expect(await imageListErrors(repositoryWith([], [entry]))).toEqual([
    `next image ui:2${nextDigest} of approved image ui:1${digest}: provenance must be signed: true; the mirror copies only a signed next image`,
  ]);
});

test("the approved list leaves out the next digest, so no pin or admission check reads it", () => {
  const repository = repositoryWith(
    [],
    [
      withNext(approved("kore-ui", `ui:1${digest}`, "kore-ui"), {
        image: `ui:2${nextDigest}`,
        evidence,
      }),
    ],
  );
  expect(approvedImageList(repository)).toEqual([
    { name: "kore-ui", image: `ui:1${digest}`, evidence, seed: false },
  ]);
});
