import type { RunOptions, RunResult, Runner } from "./runner.js";

const LOCATION_QUERIES = new Set([
  "rev-parse --show-toplevel",
  "rev-parse --path-format=absolute --git-common-dir",
]);
const LOCATION_ENV = ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR"] as const;

type Environment = () => Readonly<Record<string, string | undefined>>;

export class GitLocationCache implements Runner {
  private readonly answers = new Map<string, Promise<RunResult>>();

  constructor(
    private readonly inner: Runner,
    private readonly env: Environment,
  ) {}

  run(
    command: string,
    args: readonly string[],
    options: RunOptions = {},
  ): Promise<RunResult> {
    const key = this.keyOf(command, args, options);
    if (key === undefined) {
      return this.inner.run(command, args, options);
    }
    const known = this.answers.get(key);
    if (known !== undefined) {
      return known;
    }
    const answer = this.inner.run(command, args, options).then(
      (result) => {
        if (result.code !== 0) {
          this.answers.delete(key);
        }
        return result;
      },
      (error: unknown) => {
        this.answers.delete(key);
        throw error;
      },
    );
    this.answers.set(key, answer);
    return answer;
  }

  private keyOf(
    command: string,
    args: readonly string[],
    options: RunOptions,
  ): string | undefined {
    if (command !== "git" || !LOCATION_QUERIES.has(args.join(" "))) {
      return undefined;
    }
    const env = options.env ?? this.env();
    return JSON.stringify([
      args,
      options.cwd ?? "",
      ...LOCATION_ENV.map((name) => env[name] ?? ""),
    ]);
  }
}
