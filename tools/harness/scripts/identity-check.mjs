import { spawnSync } from "node:child_process";
import { extname } from "node:path";

function run(command, args, input) {
  const result = spawnSync(command, args, {
    input,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status !== 0) {
    const detail =
      result.error?.code ?? result.signal ?? `exit ${result.status}`;
    throw new Error(`${command} ${args[0]} failed (${detail})`);
  }
  return result.stdout;
}

function git(...args) {
  return run("git", ["--no-replace-objects", ...args]);
}

function parsedConfig(path, input) {
  if (extname(path) === ".json") {
    try {
      JSON.parse(input);
    } catch {
      throw new Error("invalid JSON");
    }
  }
  return run(
    "yq",
    ["-o=json", "-I=0", "explode(.) | sort_keys(..)", "-"],
    input,
  );
}

const comparers = [
  {
    matches: (path) =>
      !path.split("/").includes("templates") &&
      [".yaml", ".yml", ".json"].includes(extname(path)),
    compare: ({ path, before, after }, { readBlob }) =>
      parsedConfig(path, readBlob(before)) ===
      parsedConfig(path, readBlob(after))
        ? null
        : "parsed values differ",
  },
];

function changedFiles(base, head) {
  const fields = git(
    "diff",
    "--raw",
    "--no-abbrev",
    "--no-renames",
    "--ignore-submodules=none",
    "-z",
    base,
    head,
    "--",
  )
    .split("\0")
    .slice(0, -1);
  const changes = [];
  for (let i = 0; i < fields.length; i += 2) {
    const [beforeMode, afterMode, before, after, status] = fields[i]
      .slice(1)
      .split(" ");
    changes.push({
      path: fields[i + 1],
      beforeMode,
      afterMode,
      before,
      after,
      status,
    });
  }
  return changes;
}

function checkChange(change, context) {
  if (
    change.status !== "M" ||
    change.beforeMode !== change.afterMode ||
    !["100644", "100755"].includes(change.afterMode)
  ) {
    return "not a content-only change to an existing regular file";
  }
  const comparer = comparers.find(({ matches }) => matches(change.path));
  if (!comparer) {
    return "no identity comparer for this path";
  }
  try {
    return comparer.compare(change, context);
  } catch (error) {
    return error.message;
  }
}

function main(args) {
  if (args.length !== 2) {
    throw new Error("Usage: mise run identity-check <base> <head>");
  }
  const [base, head] = args.map((ref) =>
    git("rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`).trim(),
  );
  const changes = changedFiles(base, head);
  const context = { base, head, readBlob: (id) => git("cat-file", "blob", id) };
  const failures = changes.flatMap((change) => {
    const reason = checkChange(change, context);
    return reason === null ? [] : [{ path: change.path, reason }];
  });
  console.log(JSON.stringify({ checked: changes.length, failures }));
  return failures.length === 0 ? 0 : 1;
}

try {
  process.exitCode = main(process.argv.slice(2));
} catch (error) {
  console.error(`identity-check: ${error.message}`);
  process.exitCode = 1;
}
