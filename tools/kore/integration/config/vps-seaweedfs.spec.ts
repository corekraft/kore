import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { findRoot, loadRepository } from "../../src/config/index.js";

const roleDir = "infra/hosts/vps/roles/seaweedfs";

async function readRepo(path: string): Promise<string> {
  const root = await findRoot();
  return readFile(join(root, path), "utf8");
}

test("the vps overlay declares the backup target as interim, since it shares the host's disks", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.backup?.target.kind, "interim");
});

test("database-backups stays off in the vps overlay, so the SeaweedFS role changes nothing", async () => {
  const { environment } = await loadRepository("vps");
  assert.equal(environment.features?.["database-backups"], false);
});

test("site.yaml converges the SeaweedFS role only while database-backups is on", async () => {
  const site = await readRepo("infra/hosts/vps/site.yaml");
  assert.match(
    site,
    /kore_database_backups_flag: >-\n\s+\{\{ \(lookup\('ansible\.builtin\.file', playbook_dir ~ '\/\.\.\/\.\.\/environments\/vps\/environment\.yaml'\)\n\s+\| from_yaml\)\.features\['database-backups'\] \| default\(false\) \}\}/,
  );
  assert.match(
    site,
    /- role: seaweedfs\n\s+when: kore_database_backups_flag \| bool/,
  );
});

test("the role pins SeaweedFS 4.58 by the sha256 of its linux_amd64 archive", async () => {
  const defaults = await readRepo(`${roleDir}/defaults/main.yaml`);
  assert.match(defaults, /^seaweedfs_version: "4\.58"$/m);
  assert.match(
    defaults,
    /^seaweedfs_sha256: "3cb3b788cd8fee3405599af32ac06a47f19d9087b4beed57239befe765f2b7d7"$/m,
  );
});

test("the role pins the container image to a fingerprint, not to a floating alias", async () => {
  const defaults = await readRepo(`${roleDir}/defaults/main.yaml`);
  assert.match(defaults, /^seaweedfs_image: images:[0-9a-f]{64}$/m);
});

test("the weed server binds its services to the bridge address and to no other interface", async () => {
  const unit = await readRepo(`${roleDir}/templates/seaweedfs.service.j2`);
  assert.match(unit, /-ip\.bind=\{\{ seaweedfs_address \}\}/);
  assert.match(unit, /-s3\.ip\.bind=\{\{ seaweedfs_address \}\}/);
  assert.doesNotMatch(unit, /0\.0\.0\.0/);
});

test("the role README says plainly that SeaweedFS shares the host's disks and is not off-host", async () => {
  const readme = await readRepo(`${roleDir}/README.md`);
  assert.match(readme, /shares the host's disks/);
  assert.match(readme, /not off-host/);
});

type Task = { name: string; text: string };

function tasksOf(tasks: string): Task[] {
  return ("\n" + tasks)
    .split("\n- name: ")
    .slice(1)
    .map((chunk) => {
      const [name = "", ...body] = chunk.split("\n");
      return { name, text: body.join("\n") };
    });
}

function taskNamed(tasks: Task[], name: string): string {
  const task = tasks.find((entry) => entry.name === name);
  assert.ok(task, `task "${name}" exists`);
  return task.text;
}

test("the identities file path is named from the vps overlay's credentials secret, and no task or template carries that name as a literal", async () => {
  const defaults = await readRepo(`${roleDir}/defaults/main.yaml`);
  assert.match(
    defaults,
    /^seaweedfs_identities_secret: "\{\{ seaweedfs_vps_environment\.backup\.target\.credentials\.secret \}\}"$/m,
  );
  assert.match(
    defaults,
    /^seaweedfs_identities_path: "\{\{ seaweedfs_identities_dir \}\}\/\{\{ seaweedfs_identities_secret \}\}\.json"$/m,
  );
  for (const file of [
    "defaults/main.yaml",
    "tasks/main.yaml",
    "templates/seaweedfs.service.j2",
    "templates/seaweedfs-converge.sh.j2",
  ]) {
    assert.doesNotMatch(
      await readRepo(`${roleDir}/${file}`),
      /backup-write/,
      file,
    );
  }
});

test("the identities file lives in a root-only directory under /etc on the host, outside the repository", async () => {
  const defaults = await readRepo(`${roleDir}/defaults/main.yaml`);
  assert.match(defaults, /^seaweedfs_identities_dir: \/etc\/kore\/seaweedfs$/m);
});

test("the identities checks run before the volume and the container are touched, so a missing file changes nothing", async () => {
  const names = tasksOf(await readRepo(`${roleDir}/tasks/main.yaml`)).map(
    (task) => task.name,
  );
  const exists = names.indexOf(
    "Require the SeaweedFS identities file to exist",
  );
  assert.ok(exists >= 0, "the existence check is a task");
  assert.ok(
    exists <
      names.indexOf(
        "Create the SeaweedFS data volume as a thin volume of the pool",
      ),
  );
  assert.ok(exists < names.indexOf("Create the SeaweedFS container"));
});

test("the existence check fails with a message that names the file path and how to place it", async () => {
  const tasks = tasksOf(await readRepo(`${roleDir}/tasks/main.yaml`));
  const text = taskNamed(
    tasks,
    "Require the SeaweedFS identities file to exist",
  );
  assert.match(text, /that:\n\s+- seaweedfs_identities\.stat\.exists/);
  assert.match(
    text,
    /fail_msg: >-\n[\s\S]*\{\{ seaweedfs_identities_path \}\}/,
  );
  assert.match(text, /install -m 0400/);
});

test("the root-only check fails a file whose mode is not 0400 or whose owner or group is not root", async () => {
  const tasks = tasksOf(await readRepo(`${roleDir}/tasks/main.yaml`));
  const text = taskNamed(
    tasks,
    "Require the SeaweedFS identities file to be root-only",
  );
  assert.match(text, /seaweedfs_identities\.stat\.mode == "0400"/);
  assert.match(text, /seaweedfs_identities\.stat\.pw_name == "root"/);
  assert.match(text, /seaweedfs_identities\.stat\.gr_name == "root"/);
  assert.match(
    text,
    /fail_msg: >-\n[\s\S]*\{\{ seaweedfs_identities_path \}\}/,
  );
});

test("no template, lookup or stdin carries the identities file's value, so the value never enters an Ansible variable", async () => {
  const defaults = await readRepo(`${roleDir}/defaults/main.yaml`);
  const tasks = await readRepo(`${roleDir}/tasks/main.yaml`);
  const templates = await Promise.all(
    [
      "seaweedfs-instance.yaml.j2",
      "seaweedfs-converge.sh.j2",
      "seaweedfs.service.j2",
    ].map((file) => readRepo(`${roleDir}/templates/${file}`)),
  );
  for (const text of [defaults, tasks, ...templates]) {
    assert.doesNotMatch(
      text,
      /lookup\('ansible\.builtin\.file', seaweedfs_identities/,
    );
  }
  for (const task of tasksOf(tasks)) {
    if (task.name.includes("identities")) {
      assert.doesNotMatch(task.text, /stdin:/, task.name);
      assert.doesNotMatch(task.text, /content:/, task.name);
    }
  }
});

test("the identities checksum reads and the push run under no_log, so no value reaches the run output", async () => {
  const tasks = tasksOf(await readRepo(`${roleDir}/tasks/main.yaml`));
  for (const name of [
    "Stat the SeaweedFS identities file's checksum on the host",
    "Read the SeaweedFS identities file's checksum in the container",
    "Push the SeaweedFS identities file into the container",
  ]) {
    assert.match(taskNamed(tasks, name), /no_log: true/, name);
  }
});

test("the push copies the host file into the container by its path, as root with mode 0400, and only when the checksums differ", async () => {
  const tasks = tasksOf(await readRepo(`${roleDir}/tasks/main.yaml`));
  const push = taskNamed(
    tasks,
    "Push the SeaweedFS identities file into the container",
  );
  assert.match(push, /- file\n\s+- push\n/);
  assert.match(push, /- "0400"/);
  assert.match(push, /- "\{\{ seaweedfs_identities_path \}\}"/);
  assert.match(
    push,
    /- "\{\{ seaweedfs_name \}\}\{\{ seaweedfs_identities_container_path \}\}"/,
  );
  assert.match(push, /seaweedfs_identities_host\.stat\.checksum/);
  assert.match(push, /not ansible_check_mode/);
});

test("the SeaweedFS unit loads the identities from the container path through -s3.config", async () => {
  const unit = await readRepo(`${roleDir}/templates/seaweedfs.service.j2`);
  assert.match(
    unit,
    /-s3\.config=\{\{ seaweedfs_identities_container_path \}\}/,
  );
});

test("the identities check searches the file for a read identity under no_log, so the match never prints", async () => {
  const tasks = tasksOf(await readRepo(`${roleDir}/tasks/main.yaml`));
  const search = taskNamed(
    tasks,
    "Search the SeaweedFS identities file for a read identity",
  );
  assert.match(search, /- grep\n\s+- -Eq\n/);
  assert.match(search, /"\(Read\|List\)/);
  assert.match(search, /- "\{\{ seaweedfs_identities_path \}\}"/);
  assert.match(search, /failed_when: false/);
  assert.match(search, /no_log: true/);
});

test("the role refuses a file that holds a read identity, names the path, and does so before the volume and the container change", async () => {
  const tasks = tasksOf(await readRepo(`${roleDir}/tasks/main.yaml`));
  const names = tasks.map((task) => task.name);
  const refuse = taskNamed(
    tasks,
    "Require the SeaweedFS identities file to hold no read identity",
  );
  assert.match(refuse, /that:\n\s+- seaweedfs_identities_read\.rc == 1/);
  assert.match(
    refuse,
    /fail_msg: >-\n[\s\S]*\{\{ seaweedfs_identities_path \}\}/,
  );
  assert.doesNotMatch(refuse, /no_log: true/);
  const refuseAt = names.indexOf(
    "Require the SeaweedFS identities file to hold no read identity",
  );
  assert.ok(
    refuseAt >
      names.indexOf("Require the SeaweedFS identities file to be root-only"),
  );
  assert.ok(
    refuseAt <
      names.indexOf(
        "Create the SeaweedFS data volume as a thin volume of the pool",
      ),
  );
});
