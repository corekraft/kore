export function atLeast(version, floor) {
  const got = version.split(".").map(Number);
  const want = floor.split(".").map(Number);
  for (let i = 0; i < 3; i += 1) {
    if (got[i] !== want[i]) {
      return got[i] > want[i];
    }
  }
  return true;
}

function packageOf(path, meta) {
  if (meta.name !== undefined) {
    return meta.name;
  }
  return path.slice(
    path.lastIndexOf("node_modules/") + "node_modules/".length,
  );
}

export function lockCopyFailures(packages, name, { pinOf, fixedOf }) {
  const failures = [];
  for (const [path, meta] of Object.entries(packages)) {
    if (packageOf(path, meta) !== name) {
      continue;
    }
    const version = meta.version;
    if (version === undefined) {
      failures.push(`${path} has no version`);
      continue;
    }
    const pin = pinOf(path);
    const fixed = fixedOf(path);
    if (version !== pin) {
      failures.push(`${path} is ${version}, not the pin ${pin}`);
    }
    if (!atLeast(version, fixed)) {
      failures.push(`${path} is ${version}, below the fixed ${fixed}`);
    }
  }
  return failures;
}
