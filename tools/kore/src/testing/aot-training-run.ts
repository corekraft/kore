export interface BuildFiles {
  list(): Promise<readonly string[]>;
  read(path: string): Promise<string>;
}

export interface AotTrainingCheck {
  readonly checked: readonly string[];
  readonly findings: readonly string[];
}

interface FlagOccurrence {
  readonly flag: string;
  readonly value: string;
}

const AOT_MARKER = "AOTCacheOutput";
const DOCKER_IMAGE_PATTERN = /\bgraalvmBase\b/;
const APP_FOLDER_SOURCE = 'imageStage.get().dir("app").asFile';
const APP_FOLDER_MOUNT = "$appMount:/app";
const APP_FOLDER_MOUNT_ARGS = `"--volume", "${APP_FOLDER_MOUNT}"`;
const ENVIRONMENT_LONG_FLAGS = ["--env", "--env-file"];
const ENVIRONMENT_SHORT_FLAG = "e";
const MOUNT_LONG_FLAGS = ["--volume", "--mount", "--volumes-from", "--tmpfs"];
const MOUNT_SHORT_FLAG = "v";
const SHORT_FLAGS_TAKING_A_VALUE = "acehlmpuvw";

export class AotTrainingRuns {
  constructor(private readonly files: BuildFiles) {}

  async check(): Promise<AotTrainingCheck> {
    const checked: string[] = [];
    const findings: string[] = [];
    for (const path of await this.files.list()) {
      const text = await this.files.read(path);
      if (!text.includes(AOT_MARKER)) {
        continue;
      }
      checked.push(path);
      findings.push(...refusalsOf(path, text));
    }
    return { checked, findings };
  }
}

function refusalsOf(path: string, text: string): string[] {
  const runs = dockerRuns(text);
  const regions = runs.map((run) => run.region);
  const options = regions.flatMap(quotedTokens);
  const refusals: string[] = [];
  if (runs.some((run) => !run.hasImage)) {
    refusals.push(
      `${path} names no image argument graalvmBase in a docker run. Name the image as graalvmBase, so the check reads every docker run argument before it.`,
    );
  }
  refusals.push(
    ...regions
      .flatMap(nonLiteralArguments)
      .map(
        (argument) =>
          `${path} passes ${argument} as a docker run argument, which is not a string literal. Write each docker run argument as a string literal: the check reads only literals, so a spread or an appended list can hide an environment value or a mount.`,
      ),
  );
  refusals.push(
    ...options
      .filter((option) => option.includes("$") && option !== APP_FOLDER_MOUNT)
      .map(
        (option) =>
          `${path} passes ${option} as a docker run argument, which is a Kotlin template. Write each docker run argument as a plain string: the check cannot read what a template expands to.`,
      ),
  );
  refusals.push(
    ...occurrencesOf(
      options,
      ENVIRONMENT_LONG_FLAGS,
      ENVIRONMENT_SHORT_FLAG,
    ).map(
      ({ flag }) =>
        `${path} passes an environment value into the AOT training container with ${flag}. Remove ${flag} and its value from the docker run arguments: the training run gets no environment, only the app folder.`,
    ),
  );
  const mounts = occurrencesOf(options, MOUNT_LONG_FLAGS, MOUNT_SHORT_FLAG);
  const [onlyMount] = mounts;
  if (onlyMount === undefined) {
    refusals.push(
      `${path} mounts no folder into the AOT training container. Add ${APP_FOLDER_MOUNT_ARGS} to the docker run arguments: the training run mounts only the app folder.`,
    );
  } else if (mounts.length > 1) {
    refusals.push(
      `${path} mounts ${mounts.length} folders into the AOT training container. Remove every mount but ${APP_FOLDER_MOUNT_ARGS}: the training run mounts only the app folder.`,
    );
  } else if (onlyMount.value !== APP_FOLDER_MOUNT) {
    refusals.push(
      `${path} mounts "${onlyMount.value}" into the AOT training container. Mount only "${APP_FOLDER_MOUNT}", the app folder.`,
    );
  }
  const declarations = appMountDeclarations(text);
  if (declarations.length !== 1) {
    refusals.push(
      `${path} declares appMount ${declarations.length} times. Declare val appMount = ${APP_FOLDER_SOURCE} once: the mount "${APP_FOLDER_MOUNT}" must name the app folder.`,
    );
  } else if (declarations[0] !== APP_FOLDER_SOURCE) {
    refusals.push(
      `${path} sets appMount to ${declarations[0]}. Set val appMount = ${APP_FOLDER_SOURCE}: the mount "${APP_FOLDER_MOUNT}" must name the app folder.`,
    );
  }
  return refusals;
}

function appMountDeclarations(text: string): string[] {
  return [...text.matchAll(/^\s*val appMount\s*=\s*(.*?)\s*$/gm)].map(
    (match) => match[1] ?? "",
  );
}

function quotedTokens(text: string): string[] {
  return [...text.matchAll(/"((?:\\.|[^"\\\n])*)"/g)].map(
    (match) => match[1] ?? "",
  );
}

interface DockerRun {
  readonly region: string;
  readonly hasImage: boolean;
}

function dockerRuns(text: string): DockerRun[] {
  return [...text.matchAll(/"docker"\s*,\s*"run"/g)].map((match) => {
    const rest = text.slice((match.index ?? 0) + match[0].length);
    const image = rest.search(DOCKER_IMAGE_PATTERN);
    return image === -1
      ? { region: "", hasImage: false }
      : { region: rest.slice(0, image), hasImage: true };
  });
}

function nonLiteralArguments(region: string): string[] {
  return region
    .replace(/"(?:\\.|[^"\\\n])*"/g, " ")
    .split(/[\s,]+/)
    .filter((token) => token !== "");
}

function occurrencesOf(
  options: readonly string[],
  longFlags: readonly string[],
  shortFlag: string,
): FlagOccurrence[] {
  const found: FlagOccurrence[] = [];
  options.forEach((token, index) => {
    const next = options[index + 1] ?? "";
    const longFlag = longFlags.find(
      (flag) => token === flag || token.startsWith(`${flag}=`),
    );
    if (longFlag !== undefined) {
      const value =
        token === longFlag ? next : token.slice(longFlag.length + 1);
      found.push({ flag: longFlag, value });
      return;
    }
    const value = shortValue(token, next, shortFlag);
    if (value !== undefined) {
      found.push({ flag: `-${shortFlag}`, value });
    }
  });
  return found;
}

function shortValue(
  token: string,
  next: string,
  shortFlag: string,
): string | undefined {
  if (!/^-[A-Za-z]/.test(token) || token.startsWith("--")) {
    return undefined;
  }
  for (let at = 1; at < token.length; at++) {
    const letter = token.charAt(at);
    if (letter === shortFlag) {
      const rest = token.slice(at + 1);
      return rest === "" ? next : rest.replace(/^=/, "");
    }
    if (
      SHORT_FLAGS_TAKING_A_VALUE.includes(letter) ||
      !/[A-Za-z]/.test(letter)
    ) {
      return undefined;
    }
  }
  return undefined;
}
