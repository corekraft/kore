import { digests, packedDigest } from "./content.mjs";

const manifest = "manifest.json";
const suffix = ".zstd";
const substrateRecord =
  'the record "Kore installs Agent Substrate from unchanged copies of its upstream files"';
const onlyRebuild = `Only the rebuild steps of ${substrateRecord} remove it: they delete the database and the whole store, and they need the decision that they name.`;
const noNewBuild = `A new golden build does not remove this tag. ${onlyRebuild}`;

async function snapshotsOf(mode, store, atespace) {
  const prefix = `atespaces/${atespace}/tags/`;
  const found = new Map();
  for (const key of await store.list(prefix)) {
    const [tag, ...rest] = key.slice(prefix.length).split("/");
    const uri = `s3://${store.bucket}/${prefix}${tag}`;
    found.set(uri, [...(found.get(uri) ?? []), { key, name: rest.join("/") }]);
  }
  if (found.size === 0) {
    const next =
      mode === "record"
        ? "If a golden build runs, run the Job again later. If none runs, ask agent-runtime."
        : `Start no agent sandbox. Ask agent-runtime why. If the store was lost, do the rebuild steps of ${substrateRecord}.`;
    throw new Error(
      `The store holds no golden snapshot under s3://${store.bucket}/${prefix}. ${next}`,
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
      `${uri} holds ${other.name}, which is neither ${manifest} nor a ${suffix} object. Recorded nothing. Start no agent sandbox, and find out what wrote it. ${noNewBuild}`,
    );
  }
  if (!objects.some(({ name }) => name === manifest)) {
    throw new Error(
      `${uri} has no ${manifest}, so its upload is not complete. Recorded nothing. If an upload still runs, run the Job again later. If the tag stays incomplete, start no agent sandbox. ${noNewBuild}`,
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
        `Cannot read or unpack ${tagOf(uri)}/${name}: ${sentence(error.cause.message)} Recorded nothing. Run the Job again. If the cause repeats, start no agent sandbox and ask agent-runtime. A new golden build does not remove a bad tag. ${onlyRebuild}`,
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
        `Cannot read ${tagOf(uri)}/${name}: ${sentence(error.message)} Run the Job again. If the cause repeats, start no agent sandbox and ask agent-runtime.`,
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

const stopSandboxes = `Start no agent sandbox. Ask agent-runtime why the store differs from the ConfigMap golden-snapshot-digests. If the store was rebuilt, do the rebuild steps of ${substrateRecord}: they remove the old entries and record the new snapshots.`;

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
  const found = await snapshotsOf(mode, store, atespace);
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
