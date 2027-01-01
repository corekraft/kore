import { posix } from "node:path";

export type Filter = { paths: RegExp; except?: RegExp };
export type Repo = {
  read(path: string): string | undefined;
  kind(path: string): "file" | "directory" | undefined;
};
export type Report = { builds: number; projects: string[]; failures: string[] };

type Command = { text: string; tokens: string[] };
type Build = { context: string; dockerfile: string };
type Scope = {
  filter: Filter;
  name: string;
  repo: Repo;
  copies: Array<{ from: string; to: string }>;
  projects: string[];
  failures: string[];
};

const CHECK = ".github/workflows/check.yml";
const BUILD_SCRIPT = ".github/scripts/build-release-images.sh";

const commandsOf = (text: string): Command[] =>
  text
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .map((line) => ({
      text: line,
      tokens: line.split(/\s+/).map((token) => token.replace(/^"(.*)"$/, "$1")),
    }));

const asDirectory = (path: string) => (path.endsWith("/") ? path : `${path}/`);

const covered = (filter: Filter, path: string) =>
  filter.paths.test(path) && filter.except?.test(path) !== true;

function uncovered(path: string, named: string, scope: Scope): string {
  return `${path} is named by ${named}, and no path filter of ${scope.name} covers it. Add it to the ${scope.name} filter in ${CHECK}, or remove it from the build.`;
}

function buildOf(args: string[]): Build | undefined {
  let file: string | undefined;
  let context: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? "";
    if (arg === "--file" || arg === "-f") {
      file = args[i + 1];
      i += 1;
    } else if (arg === "--tag" || arg === "-t") {
      i += 1;
    } else if (!arg.startsWith("-")) {
      context = arg;
    }
  }
  if (context === undefined) {
    return undefined;
  }
  return { context, dockerfile: file ?? posix.join(context, "Dockerfile") };
}

function addCopy({ text, tokens }: Command, scope: Scope): void {
  if (tokens.length !== 3) {
    scope.failures.push(
      `cannot read the cp line ${text}: write cp <source> <destination>.`,
    );
    return;
  }
  const from = tokens[1] ?? "";
  scope.copies.push({ from, to: tokens[2] ?? "" });
  if (!covered(scope.filter, from)) {
    scope.failures.push(uncovered(from, text, scope));
  }
}

function addProject({ text, tokens }: Command, scope: Scope): void {
  const args = tokens.slice(tokens.indexOf("gradle") + 1);
  const at = args.indexOf("-p");
  const project = at < 0 ? undefined : args[at + 1];
  if (project === undefined) {
    scope.failures.push(
      `cannot read the gradle line ${text}: it names no project. Add -p <project> before the task.`,
    );
    return;
  }
  scope.projects.push(project);
  if (!covered(scope.filter, asDirectory(project))) {
    scope.failures.push(uncovered(project, text, scope));
  }
}

function addTemporarySource(source: string, build: Build, scope: Scope): void {
  const copy = scope.copies.find(
    (candidate) =>
      candidate.to === source || candidate.to.endsWith(`/${source}`),
  );
  if (copy === undefined) {
    scope.failures.push(
      `${build.dockerfile} copies ${source} from the temporary context, and no cp line of ${BUILD_SCRIPT} fills it. Add the cp line, or remove the copy.`,
    );
  } else if (
    !scope.projects.some((project) => copy.from.startsWith(`${project}/`))
  ) {
    scope.failures.push(
      `${source} comes from ${copy.from}, and no gradle project of ${BUILD_SCRIPT} builds that path. Add the gradle line that builds it, with -p.`,
    );
  }
}

function addSource(
  source: string,
  line: string,
  build: Build,
  scope: Scope,
): void {
  if (build.context.startsWith("$")) {
    addTemporarySource(source, build, scope);
    return;
  }
  const joined = posix.join(build.context, source);
  const kind = scope.repo.kind(joined);
  if (kind === undefined) {
    scope.failures.push(
      `${build.dockerfile} copies ${joined}, and the spec cannot find it in the repository. Check the COPY line: ${line}.`,
    );
    return;
  }
  const path = kind === "directory" ? asDirectory(joined) : joined;
  if (!covered(scope.filter, path)) {
    scope.failures.push(uncovered(path, line, scope));
  }
}

function addCopyLine(line: string, build: Build, scope: Scope): void {
  if (line.endsWith("\\")) {
    scope.failures.push(
      `${build.dockerfile} continues a COPY line onto the next line, and the spec reads one line: ${line}. Write the COPY on one line.`,
    );
    return;
  }
  const args = line
    .split(/\s+/)
    .slice(1)
    .filter((arg) => !arg.startsWith("--"));
  if (args.length < 2) {
    scope.failures.push(
      `cannot read the COPY line ${line} of ${build.dockerfile}: it names no destination. Write the sources, then the destination.`,
    );
    return;
  }
  for (const source of args.slice(0, -1)) {
    addSource(source, line, build, scope);
  }
}

function addBuild({ text, tokens }: Command, scope: Scope): void {
  const build = buildOf(tokens.slice(2));
  if (build === undefined) {
    scope.failures.push(
      `cannot read the docker build line ${text}: it names no build context. Add the context as its last argument.`,
    );
    return;
  }
  if (scope.repo.kind(build.dockerfile) !== "file") {
    scope.failures.push(
      `cannot read ${build.dockerfile}, the Dockerfile of ${text}. Check its --file path, or the build context.`,
    );
    return;
  }
  if (!covered(scope.filter, build.dockerfile)) {
    scope.failures.push(uncovered(build.dockerfile, text, scope));
  }
  const copies = (scope.repo.read(build.dockerfile) ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => /^COPY\s/.test(line) && !/\s--from=/.test(line));
  for (const line of copies) {
    addCopyLine(line, build, scope);
  }
}

export function compare(
  script: string,
  filter: Filter,
  repo: Repo,
  name: string,
): Report {
  const scope: Scope = {
    filter,
    name,
    repo,
    copies: [],
    projects: [],
    failures: [],
  };
  const commands = commandsOf(script);
  for (const command of commands) {
    if (command.tokens[0] === "cp") {
      addCopy(command, scope);
    } else if (command.tokens.includes("gradle")) {
      addProject(command, scope);
    }
  }
  const builds = commands.filter(
    ({ tokens }) => tokens[0] === "docker" && tokens[1] === "build",
  );
  for (const command of builds) {
    addBuild(command, scope);
  }
  return {
    builds: builds.length,
    projects: scope.projects,
    failures: scope.failures,
  };
}
