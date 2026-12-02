// Docs: docs/domains/images/decisions/0170-app-images-are-trusted-by-the-platform-workflow-identity-and-three-attestations.md
// The images an application declares for the platform's reusable workflow (ADR 0170, #1565): the
// one-line semver in VERSION and the list in images.json, both at the app root. The planner reads
// nothing itself; the caller passes the file texts and the kind of each path it names, so every rule
// is observed over plain values.

const VERSION = /^\d+\.\d+\.\d+$/;
// A lower-case OCI repository component: letters and digits, with . _ or - only between them.
const IMAGE_NAME = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;

export interface AppImage {
  name: string;
  context: string;
  dockerfile: string;
  carriesPlan: boolean;
}

export interface AppImagesPlan {
  version: string;
  migrations: boolean;
  images: AppImage[];
}

export type PathKind = "file" | "directory";

export interface AppImagesInput {
  /** The text of VERSION at the app root, or undefined when the file is absent. */
  versionText: string | undefined;
  /** The text of images.json at the app root, or undefined when the file is absent. */
  imagesText: string | undefined;
  /** Whether the app has a migrations/ directory at its root. */
  migrations: boolean;
  /** The kind of a path inside the app, or undefined when nothing exists there. */
  kindOf(path: string): Promise<PathKind | undefined>;
}

/**
 * Validates the app's version and image declaration. Fails closed: every problem is reported
 * together, and a plan is returned only when the declaration is usable. The one image that carries
 * the migration plan is required when migrations/ exists, and allowed at most once otherwise.
 */
export async function planAppImages(
  input: AppImagesInput,
): Promise<AppImagesPlan> {
  const problems: string[] = [];
  const version = versionOf(input.versionText, problems);
  const entries = entriesOf(input.imagesText, problems);
  const images: AppImage[] = [];
  let valid = 0;
  for (const [index, entry] of (entries ?? []).entries()) {
    const image = imageOf(entry, index, images, problems);
    if (image !== undefined) {
      valid += 1;
      images.push(image);
    }
  }
  if (entries !== undefined) {
    for (const [index, image] of images.entries()) {
      await pathProblems(input, image, index, problems);
    }
    if (valid === entries.length) {
      carrierProblems(images, input.migrations, problems);
    }
  }
  if (version === undefined || problems.length > 0) {
    throw new Error(problems.join("\n"));
  }
  return { version, migrations: input.migrations, images };
}

function versionOf(
  text: string | undefined,
  problems: string[],
): string | undefined {
  if (text === undefined) {
    problems.push(
      "VERSION is missing at the app root; add a one-line file with the app's semver, such as 1.2.3",
    );
    return undefined;
  }
  const version = text.trim();
  if (!VERSION.test(version)) {
    problems.push(
      `VERSION must hold one semver such as 1.2.3; got "${version}"`,
    );
    return undefined;
  }
  return version;
}

function entriesOf(
  text: string | undefined,
  problems: string[],
): unknown[] | undefined {
  if (text === undefined) {
    problems.push(
      "images.json is missing at the app root; list each image as {name, context, dockerfile, carriesPlan}",
    );
    return undefined;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    problems.push(`images.json is not valid JSON: ${reason}`);
    return undefined;
  }
  if (!Array.isArray(parsed) || parsed.length === 0) {
    problems.push("images.json must be a non-empty list of images");
    return undefined;
  }
  return parsed;
}

/** One declared image, or undefined when its fields are unusable; each problem is named by its index. */
function imageOf(
  entry: unknown,
  index: number,
  accepted: AppImage[],
  problems: string[],
): AppImage | undefined {
  const at = `images.json[${index}]`;
  if (!isRecord(entry)) {
    problems.push(
      `${at} must be an object with name, context, dockerfile and carriesPlan`,
    );
    return undefined;
  }
  const { name, context, dockerfile, carriesPlan } = entry;
  const before = problems.length;
  if (typeof name !== "string") {
    problems.push(`${at} needs a name`);
  } else if (!IMAGE_NAME.test(name)) {
    problems.push(
      `${at} name "${name}" must be lower-case letters and digits, with . _ or - between them`,
    );
  } else if (accepted.some((image) => image.name === name)) {
    problems.push(
      `${at} repeats the name "${name}"; each image needs its own name`,
    );
  }
  if (!isInsideApp(context)) {
    problems.push(`${at} context must be a relative path inside the app`);
  }
  if (!isInsideApp(dockerfile)) {
    problems.push(`${at} dockerfile must be a relative path inside the app`);
  }
  if (typeof carriesPlan !== "boolean") {
    problems.push(`${at} needs carriesPlan: true or false`);
  }
  if (
    problems.length > before ||
    typeof name !== "string" ||
    !isInsideApp(context) ||
    !isInsideApp(dockerfile) ||
    typeof carriesPlan !== "boolean"
  ) {
    return undefined;
  }
  return { name, context, dockerfile, carriesPlan };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** A relative path that stays inside the app: no absolute start, no parent step, not empty. */
function isInsideApp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value !== "" &&
    !value.startsWith("/") &&
    !value.split("/").includes("..")
  );
}

async function pathProblems(
  input: AppImagesInput,
  image: AppImage,
  index: number,
  problems: string[],
): Promise<void> {
  const at = `images.json[${index}]`;
  if ((await input.kindOf(image.context)) !== "directory") {
    problems.push(
      `${at} context ${image.context} is not a directory in the app`,
    );
  }
  if ((await input.kindOf(image.dockerfile)) !== "file") {
    problems.push(
      `${at} dockerfile ${image.dockerfile} is not a file in the app`,
    );
  }
}

function carrierProblems(
  images: AppImage[],
  migrations: boolean,
  problems: string[],
): void {
  const carriers = images.filter((image) => image.carriesPlan).length;
  if (migrations && carriers !== 1) {
    problems.push(
      `migrations/ exists, so exactly one image must carry the plan (carriesPlan: true); found ${carriers}`,
    );
  } else if (!migrations && carriers > 1) {
    problems.push(`at most one image may carry the plan; found ${carriers}`);
  }
}
