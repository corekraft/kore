import { digests, packedDigest } from "./content.mjs";

const manifest = "manifest.json";
const suffix = ".zstd";

async function snapshotsOf(store, atespace) {
  const prefix = `atespaces/${atespace}/tags/`;
  const found = new Map();
  for (const key of await store.list(prefix)) {
    const [tag, ...rest] = key.slice(prefix.length).split("/");
    const uri = `s3://${store.bucket}/${prefix}${tag}`;
    found.set(uri, [...(found.get(uri) ?? []), { key, name: rest.join("/") }]);
  }
  if (found.size === 0) {
    throw new Error(
      `The store holds no golden snapshot under s3://${store.bucket}/${prefix}. Build the golden snapshot, then run the Job again.`,
    );
  }
  return found;
}

function refuseIncomplete(uri, objects) {
  const other = objects.find(
    ({ name }) => name !== manifest && !name.endsWith(suffix),
  );
  if (other) {
    throw new Error(
      `${uri} holds ${other.name}, which is neither ${manifest} nor a ${suffix} object. Recorded nothing. Find out what wrote it.`,
    );
  }
  if (!objects.some(({ name }) => name === manifest)) {
    throw new Error(
      `${uri} has no ${manifest}, so its upload is not complete. Recorded nothing. Build the golden snapshot again.`,
    );
  }
}

const tagOf = (uri) => uri.slice(uri.lastIndexOf("/") + 1);
const sentence = (text) => text.replace(/\.?$/, ".");

async function measure(store, uri, objects) {
  const measured = [];
  for (const { key, name } of objects) {
    try {
      measured.push({ name, ...(await digests(name, store.read(key))) });
    } catch (error) {
      throw new Error(
        `Cannot read or unpack ${tagOf(uri)}/${name}: ${sentence(error.message)} Recorded nothing. Run the Job again. If the cause repeats, build the golden snapshot again.`,
        { cause: error },
      );
    }
  }
  return measured;
}

async function hash(store, uri, objects) {
  const hashed = [];
  for (const { key, name } of objects) {
    try {
      hashed.push({ name, ...(await packedDigest(store.read(key))) });
    } catch (error) {
      throw new Error(
        `Cannot read ${tagOf(uri)}/${name}: ${sentence(error.message)} Run the Job again.`,
        { cause: error },
      );
    }
  }
  return hashed;
}

function compare(uri, entry, objects) {
  const recorded = new Map(entry?.objects.map((item) => [item.name, item]));
  const stored = new Map(objects.map((item) => [item.name, item]));
  const names = [...new Set([...recorded.keys(), ...stored.keys()])].sort();
  return names.map((name) => {
    const [was, is] = [recorded.get(name), stored.get(name)];
    const equal = was?.sha256 === is?.sha256 && was?.size === is?.size;
    return { line: `${tagOf(uri)}/${name}`, equal };
  });
}

const stopSandboxes =
  'Start no agent sandbox. Ask agent-runtime why the store differs from the ConfigMap golden-snapshot-digests. If the store was rebuilt, do the rebuild steps of the record "Kore installs Agent Substrate from unchanged copies of its upstream files": they remove the old entries and record the new snapshots.';

function outcome(verdicts) {
  const passed = verdicts.every(({ equal }) => equal);
  const word = (equal) => (equal ? "equal" : "different");
  return {
    passed,
    lines: [
      ...verdicts.map(({ line, equal }) => `${line} ${word(equal)}`),
      ...(passed ? [] : [stopSandboxes]),
      `result ${word(passed)}`,
    ],
  };
}

export async function digestRun({ mode, atespace, store, ledger, now }) {
  if (mode !== "record" && mode !== "verify") {
    throw new Error(`The mode is ${mode}. Give record or verify.`);
  }
  const found = await snapshotsOf(store, atespace);
  if (mode === "record") {
    for (const [uri, objects] of found) refuseIncomplete(uri, objects);
  }
  const { record, version } = await ledger.read();
  const entries = new Map(
    record?.snapshots.map((entry) => [entry.snapshotUri, entry]),
  );
  const added = [];
  const verdicts = [];
  for (const uri of [...new Set([...entries.keys(), ...found.keys()])].sort()) {
    const stored = found.get(uri) ?? [];
    const entry = entries.get(uri);
    if (mode === "record" && !entry) {
      const objects = await measure(store, uri, stored);
      added.push({ snapshotUri: uri, recordedAt: now(), objects });
      verdicts.push(...compare(uri, { objects }, objects));
    } else {
      verdicts.push(...compare(uri, entry, await hash(store, uri, stored)));
    }
  }
  if (added.length > 0) {
    const snapshots = [...(record?.snapshots ?? []), ...added];
    await ledger.write({ version: 1, snapshots }, version);
  }
  return outcome(verdicts);
}
