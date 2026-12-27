import assert from "node:assert/strict";
import {
  ARCHIVE_DIR,
  BIN_DIR,
  CACHE_DIR,
  MEMBERS,
  PREFIX,
  SHA256,
  URL,
  VERSION,
  argOf,
  argsOf,
  assertInOrder,
  assertOnRegister,
  assertReads,
  commandOf,
  conditionsOf,
  failsWith,
  flatDefaults,
  moduleOf,
  readSteps,
  render,
  taskMentioning,
  INSTALL_FILE,
  type Defaults,
  type DevTask,
} from "./vps-agent-runner-spike-firecracker-support.js";

const ALLOWED_MODULES = [
  "ansible.builtin.assert",
  "ansible.builtin.stat",
  "ansible.builtin.file",
  "ansible.builtin.copy",
  "ansible.builtin.get_url",
  "ansible.builtin.command",
  "ansible.builtin.slurp",
  "ansible.builtin.template",
  "ansible.builtin.set_fact",
];
const ALLOWED_COMMANDS = [
  "cat ",
  "dmsetup status",
  "tar -tzf ",
  "tar -xzf ",
  "k3s kubectl",
];
const UNPACK_GUARD = "spike_firecracker_unpack | bool";

function assertNoBinaryRuns(tasks: readonly DevTask[], defaults: Defaults) {
  for (const task of tasks) {
    assert.ok(
      ALLOWED_MODULES.includes(moduleOf(task)),
      `task "${task.name}" uses ${moduleOf(task)}, and the Firecracker install may use only ${ALLOWED_MODULES.join(", ")}, so no module runs a script or a binary from the archive`,
    );
  }
  const commands = tasks
    .filter((task) => task["ansible.builtin.command"] !== undefined)
    .map((task) => render(commandOf(task), defaults));
  for (const cmd of commands) {
    assert.ok(
      ALLOWED_COMMANDS.some((allowed) => cmd.startsWith(allowed)),
      `the command "${cmd}" must start with one of ${ALLOWED_COMMANDS.join(", ")}: the role never runs a binary from the archive`,
    );
    assert.ok(
      !cmd.includes(`${BIN_DIR}/`) && !cmd.includes("--version"),
      `the command "${cmd}" must not run an installed binary`,
    );
  }
}

function assertDownloadAndListing(
  tasks: readonly DevTask[],
  defaults: Defaults,
) {
  const download = taskMentioning(tasks, "get_url", "ansible.builtin.get_url");
  assert.equal(render(argOf(download, "url"), defaults), URL);
  assert.equal(
    render(argOf(download, "checksum"), defaults),
    `sha256:${SHA256}`,
  );
  const archive = render(argOf(download, "dest"), defaults);
  assert.ok(archive.startsWith(`${CACHE_DIR}/`));
  const list = taskMentioning(tasks, "tar -tzf", "ansible.builtin.command");
  assert.equal(render(commandOf(list), defaults), `tar -tzf ${archive}`);
  assertReads(list);
  const check = assertOnRegister(tasks, list);
  failsWith(
    check,
    "agent_runner_spike_firecracker_url",
    "agent_runner_spike_firecracker_sha256",
  );
  const that = JSON.stringify(check["ansible.builtin.assert"]?.that);
  for (const name of ["archive_dir", "archive_firecracker", "archive_jailer"]) {
    assert.ok(that.includes(name), `the archive check must name ${name}`);
  }
  return { download, list, check, archive };
}

function copiesOf(tasks: readonly DevTask[]): DevTask[] {
  return tasks.filter(
    (task) =>
      moduleOf(task) === "ansible.builtin.copy" &&
      argsOf(task)["remote_src"] === true,
  );
}

function assertBinariesAreInstalled(
  tasks: readonly DevTask[],
  defaults: Defaults,
) {
  const extract = taskMentioning(tasks, "tar -xzf", "ansible.builtin.command");
  const cmd = render(commandOf(extract), defaults);
  const named = cmd
    .split(" ")
    .filter((part) => part.startsWith(`${ARCHIVE_DIR}/`));
  assert.deepEqual(named, MEMBERS);
  assert.ok(cmd.includes(` -C ${CACHE_DIR}/`), "unpack into a scratch folder");
  assert.ok(!cmd.includes(` -C ${PREFIX}`), "never unpack into the install");
  const copies = copiesOf(tasks);
  assert.deepEqual(
    copies.map((task) => render(argOf(task, "dest"), defaults)).sort(),
    [`${BIN_DIR}/firecracker`, `${BIN_DIR}/jailer`],
  );
  for (const task of copies) {
    assert.equal(argsOf(task)["mode"], "0755");
    assert.equal(argsOf(task)["owner"], "root");
    assert.ok(render(argOf(task, "src"), defaults).startsWith(`${CACHE_DIR}/`));
  }
  for (const task of [extract, ...copies]) {
    assert.ok(
      conditionsOf(task).includes(UNPACK_GUARD),
      `task "${task.name}" must run only when the release is to be unpacked, so a second run changes nothing`,
    );
  }
  return { extract, copies };
}

function assertMarkerAndOrder(
  tasks: readonly DevTask[],
  defaults: Defaults,
  steps: ReturnType<typeof assertDownloadAndListing> &
    ReturnType<typeof assertBinariesAreInstalled>,
) {
  const marker = taskMentioning(
    tasks,
    '/.kore-version"',
    "ansible.builtin.copy",
  );
  assert.equal(
    render(argOf(marker, "dest"), defaults),
    `${PREFIX}/.kore-version`,
  );
  assert.equal(
    render(argOf(marker, "content"), defaults),
    `${VERSION} ${SHA256}\n`,
  );
  const removal = tasks.find(
    (task) =>
      argsOf(task)["state"] === "absent" &&
      render(String(argsOf(task)["path"]), defaults) === PREFIX,
  );
  assert.ok(removal, "the install needs a task that removes another version");
  assert.ok(
    conditionsOf(removal).some(
      (c) => c.includes("!=") && c.includes("_marker"),
    ),
  );
  const [firstCopy] = steps.copies;
  assert.ok(firstCopy);
  assertInOrder(
    tasks,
    steps.download,
    steps.list,
    steps.check,
    removal,
    steps.extract,
    firstCopy,
    marker,
  );
}

export async function assertArchiveIsVerifiedListedAndNeverRun(): Promise<void> {
  const defaults = await flatDefaults();
  const tasks = await readSteps(INSTALL_FILE);
  assertNoBinaryRuns(tasks, defaults);
  const listed = assertDownloadAndListing(tasks, defaults);
  const installed = assertBinariesAreInstalled(tasks, defaults);
  assertMarkerAndOrder(tasks, defaults, { ...listed, ...installed });
}
