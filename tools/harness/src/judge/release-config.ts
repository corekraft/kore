import { ReleaseRefusal } from "./release-refusal.js";

export interface ChangelogSection {
  readonly type: string;
  readonly section: string;
  readonly hidden?: boolean;
}

export interface ReleaseConfig {
  readonly patchForFeature: boolean;
  readonly sections: readonly ChangelogSection[];
  readonly header: string;
  readonly footer: string;
}

const DEFAULT_HEADER = ":robot: I have created a release *beep* *boop*";
const DEFAULT_FOOTER =
  "This PR was generated with [Release Please](https://github.com/googleapis/release-please). See [documentation](https://github.com/googleapis/release-please#release-please).";

const ROOT_ONLY = /^\{"\.":\{("initial-version":"[\d.]+")?\}\}$/;

const READ_KEYS: Record<string, (value: unknown) => boolean> = {
  $schema: () => true,
  "release-type": (value) => value === "simple",
  "include-component-in-tag": (value) => value === false,
  "include-v-in-tag": (value) => value === true,
  "bump-minor-pre-major": () => true,
  "bump-patch-for-minor-pre-major": () => true,
  "changelog-sections": Array.isArray,
  "pull-request-header": (value) => typeof value === "string",
  "pull-request-footer": (value) => typeof value === "string",
  packages: (value) => ROOT_ONLY.test(JSON.stringify(value)),
};

function parsed(text: string | undefined): Record<string, unknown> {
  try {
    const value: unknown = JSON.parse(text ?? "null");
    return typeof value === "object" && value !== null
      ? (value as Record<string, unknown>)
      : {};
  } catch (error) {
    if (error instanceof SyntaxError) {
      return {};
    }
    throw error;
  }
}

export function readReleaseConfig(text: string | undefined): ReleaseConfig {
  const config = parsed(text);
  const sections = config["changelog-sections"];
  ReleaseRefusal.unless(
    Array.isArray(sections),
    19,
    "main holds no readable release-please-config.json",
  );
  for (const [key, value] of Object.entries(config)) {
    ReleaseRefusal.unless(
      READ_KEYS[key]?.(value) === true,
      19,
      `release-please-config.json on main holds "${key}", which the proof does not read`,
    );
  }
  return {
    patchForFeature: config["bump-patch-for-minor-pre-major"] === true,
    sections: sections as ChangelogSection[],
    header:
      (config["pull-request-header"] as string | undefined) || DEFAULT_HEADER,
    footer:
      (config["pull-request-footer"] as string | undefined) || DEFAULT_FOOTER,
  };
}
