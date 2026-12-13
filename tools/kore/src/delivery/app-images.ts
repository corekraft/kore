import { visibilityOf, type ImageVisibility } from "./app-image-visibility.js";

const VERSION = /^\d+\.\d+\.\d+$/;
const IMAGE_NAME = /^[a-z0-9]+(?:[._-][a-z0-9]+)*$/;
const JIB_FILES = ["gradlew", "build.gradle.kts"] as const;

export interface DockerfileImage extends ImageVisibility {
  name: string;
  context: string;
  dockerfile: string;
  carriesPlan: boolean;
}

export interface JibImage extends ImageVisibility {
  name: string;
  context: string;
  builder: "jib";
  carriesPlan: boolean;
}

export type AppImage = DockerfileImage | JibImage;

export interface AppImagesPlan {
  version: string;
  migrations: boolean;
  images: AppImage[];
}

export type PathKind = "file" | "directory";

export interface AppImagesInput {
  versionText: string | undefined;
  imagesText: string | undefined;
  migrations: boolean;
  kindOf(path: string): Promise<PathKind | undefined>;
  realPathOf(path: string): Promise<string | undefined>;
}

export async function planAppImages(
  input: AppImagesInput,
): Promise<AppImagesPlan> {
  const problems: string[] = [];
  const version = versionOf(input.versionText, problems);
  const entries = entriesOf(input.imagesText, problems);
  const images: AppImage[] = [];
  const positions: number[] = [];
  let valid = 0;
  for (const [index, entry] of (entries ?? []).entries()) {
    const image = imageOf(entry, index, images, problems);
    if (image !== undefined) {
      valid += 1;
      images.push(image);
      positions.push(index);
    }
  }
  if (entries !== undefined) {
    for (const [slot, image] of images.entries()) {
      const index = positions[slot];
      if (index !== undefined) {
        await pathProblems(input, image, index, problems);
      }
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

function imageOf(
  entry: unknown,
  index: number,
  accepted: AppImage[],
  problems: string[],
): AppImage | undefined {
  const at = `images.json[${index}]`;
  if (!isRecord(entry)) {
    problems.push(
      `${at} must be an object with name, context, carriesPlan and either dockerfile or builder "jib"`,
    );
    return undefined;
  }
  const { name, context, dockerfile, builder, carriesPlan, visibility } = entry;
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
  formProblems(builder, dockerfile, at, problems);
  if (
    builder === undefined &&
    dockerfile !== undefined &&
    !isInsideApp(dockerfile)
  ) {
    problems.push(`${at} dockerfile must be a relative path inside the app`);
  }
  if (typeof carriesPlan !== "boolean") {
    problems.push(`${at} needs carriesPlan: true or false`);
  }
  if (
    problems.length > before ||
    typeof name !== "string" ||
    !isInsideApp(context) ||
    (builder === undefined && !isInsideApp(dockerfile)) ||
    typeof carriesPlan !== "boolean"
  ) {
    return undefined;
  }
  if (builder === "jib") {
    return {
      name,
      context,
      builder: "jib",
      carriesPlan,
      ...visibilityOf(visibility, name, at, problems),
    };
  }
  if (!isInsideApp(dockerfile)) {
    return undefined;
  }
  return {
    name,
    context,
    dockerfile,
    carriesPlan,
    ...visibilityOf(visibility, name, at, problems),
  };
}

function formProblems(
  builder: unknown,
  dockerfile: unknown,
  at: string,
  problems: string[],
): void {
  if (builder === undefined && dockerfile === undefined) {
    problems.push(`${at} needs a dockerfile, or builder "jib" for a Jib image`);
  } else if (builder !== undefined && dockerfile !== undefined) {
    problems.push(
      `${at} has both builder and dockerfile; remove one: builder "jib" for a Jib image, or dockerfile for a Dockerfile image`,
    );
  } else if (builder !== undefined && builder !== "jib") {
    problems.push(
      `${at} builder ${JSON.stringify(builder)} is not supported; the only builder is "jib"`,
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isInsideApp(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value !== "" &&
    !value.startsWith("/") &&
    !value.split("/").includes("..")
  );
}

async function linkOut(
  input: AppImagesInput,
  root: string | undefined,
  path: string,
): Promise<string | undefined> {
  if (root === undefined) {
    return undefined;
  }
  const real = await input.realPathOf(path);
  return real === undefined || isInsideTree(root, real) ? undefined : real;
}

function isInsideTree(root: string, real: string): boolean {
  const prefix = root.endsWith("/") ? root : `${root}/`;
  return real === root || real.startsWith(prefix);
}

function linkProblem(
  at: string,
  image: AppImage,
  field: "context" | "dockerfile",
  path: string,
  real: string,
): string {
  const kind = field === "context" ? "folder" : "file";
  return `${at} image "${image.name}" ${field} ${path} leaves the app through a link to ${real}; replace the link with a ${kind} inside the app`;
}

async function pathProblems(
  input: AppImagesInput,
  image: AppImage,
  index: number,
  problems: string[],
): Promise<void> {
  const at = `images.json[${index}]`;
  const root = await input.realPathOf(".");
  const contextLink = await linkOut(input, root, image.context);
  const contextIsDirectory =
    (await input.kindOf(image.context)) === "directory";
  if (contextLink !== undefined) {
    problems.push(
      linkProblem(at, image, "context", image.context, contextLink),
    );
  } else if (!contextIsDirectory) {
    problems.push(
      `${at} context ${image.context} is not a directory in the app`,
    );
  }
  if ("dockerfile" in image) {
    const dockerfileLink = await linkOut(input, root, image.dockerfile);
    if (dockerfileLink !== undefined) {
      problems.push(
        linkProblem(at, image, "dockerfile", image.dockerfile, dockerfileLink),
      );
    } else if ((await input.kindOf(image.dockerfile)) !== "file") {
      problems.push(
        `${at} dockerfile ${image.dockerfile} is not a file in the app`,
      );
    }
    return;
  }
  if (contextLink !== undefined || !contextIsDirectory) {
    return;
  }
  for (const file of JIB_FILES) {
    if ((await input.kindOf(`${image.context}/${file}`)) !== "file") {
      problems.push(
        `${at} context ${image.context} has no ${file}; a Jib image needs gradlew and build.gradle.kts in its context`,
      );
    }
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
