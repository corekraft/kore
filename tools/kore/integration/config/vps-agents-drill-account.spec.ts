import assert from "node:assert/strict";
import { test } from "vitest";
import { readRoot, role } from "./vps-agents-delivery-support.js";

const SERVICE = `${role}/templates/kore-weekly-drill.service.j2`;
const WRAPPER = `${role}/files/kore-weekly-drill.sh`;

function taskBlocks(tasks: string, pattern: RegExp): string[] {
  return tasks
    .split(/^- name: /m)
    .filter((block) => pattern.test(block.split("\n")[0] ?? ""));
}

test("the defaults name the drill account's home and the server's PostgreSQL version, and keep the flag off", async () => {
  const defaults = await readRoot(`${role}/defaults/main.yaml`);

  assert.match(defaults, /^agents_drill_user: kore-drill$/m);
  assert.match(defaults, /^agents_drill_home: \/var\/lib\/kore-drill$/m);
  assert.match(defaults, /^agents_postgres_version: "17"$/m);
  assert.match(
    defaults,
    /^agents_weekly_drill_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['database-backups'\] \| default\(false\) \}\}"$/m,
  );
});

test("the role creates the drill account as a system account with its own home, no login shell and no docker group", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const block = taskBlocks(tasks, /create the drill account/i)[0];

  assert.ok(block, "the role has the task that creates the drill account");
  assert.match(
    block,
    /^ {2}when: agents_weekly_drill_enabled and agents_local_environment\.features\['database-backups'\] \| default\(false\)$/m,
  );
  assert.match(block, /^ {4}name: "\{\{ agents_drill_user \}\}"$/m);
  assert.match(block, /^ {4}system: true$/m);
  assert.match(block, /^ {4}home: "\{\{ agents_drill_home \}\}"$/m);
  assert.match(block, /^ {4}create_home: true$/m);
  assert.match(block, /^ {4}shell: \/usr\/sbin\/nologin$/m);
  assert.match(block, /^ {4}groups: \[\]$/m);
  assert.match(block, /^ {4}append: false$/m);
  assert.doesNotMatch(block, /docker/);
});

test("the role no longer refuses to run because the drill account is missing, since it now creates the account", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);

  assert.doesNotMatch(tasks, /No account named \{\{ agents_drill_user \}\}/);
  assert.doesNotMatch(tasks, /getent passwd \{\{ agents_drill_user \}\}/);
});

test("the role installs the PostgreSQL server package the throwaway drill server needs, only while the flag is on", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const block = taskBlocks(tasks, /PostgreSQL server/i)[0];

  assert.ok(block, "the role has the task that installs PostgreSQL");
  assert.match(
    block,
    /^ {2}when: agents_weekly_drill_enabled and agents_local_environment\.features\['database-backups'\] \| default\(false\)$/m,
  );
  assert.match(block, /ansible\.builtin\.apt:/);
  assert.match(block, /name: "postgresql-\{\{ agents_postgres_version \}\}"/);
});

test("the role copies the age tools into a root-owned directory the drill account can run, not the agent's home", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const copy = taskBlocks(tasks, /age tools/i)[0];

  assert.ok(copy, "the role has the task that copies the age tools");
  assert.match(copy, /^ {2}when: agents_weekly_drill_enabled$/m);
  assert.match(copy, /remote_src: true/);
  assert.match(
    copy,
    /dest: "\/usr\/local\/libexec\/kore-drill\/bin\/\{\{ item\.path \| basename \}\}"/,
  );
  assert.match(copy, /owner: root/);
  assert.match(copy, /mode: "0755"/);
  assert.doesNotMatch(
    tasks,
    /runuser -l \{\{ agents_user \}\} -c 'mise where age'/,
  );
});

test("the identity step finds age-keygen in the root-owned directory, not in the agent's mise install", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const identity = taskBlocks(tasks, /drill identity on kore-agents/i)[0];

  assert.ok(identity, "the role has the drill identity task");
  assert.match(identity, /AGE_DIR: \/usr\/local\/libexec\/kore-drill\/bin$/m);
  assert.doesNotMatch(identity, /mise where/);
});

test("the unit runs as the drill account with HOME set to the drill account's home", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(unit, /^User=\{\{ agents_drill_user \}\}$/m);
  assert.match(unit, /^Environment=HOME=\{\{ agents_drill_home \}\}$/m);
  assert.doesNotMatch(unit, /Environment=HOME=\/home\//);
});

test("the unit's PATH puts the root-owned age tools first and does not start under the agent's home", async () => {
  const unit = await readRoot(SERVICE);
  const path = unit.match(/^Environment=PATH=(.*)$/m)?.[1] ?? "";

  assert.ok(
    path.startsWith("/usr/local/libexec/kore-drill/node-"),
    "the drill account finds node and npm before anything else",
  );
  assert.match(
    path,
    /:\/usr\/local\/libexec\/kore-drill\/bin:/,
    "the drill account finds age-keygen among its root-owned tools",
  );
  assert.doesNotMatch(
    path,
    /\/home\//,
    "no entry of the PATH is a writable home of the agent account",
  );
});

test("the agent account builds the kore tools, and the role stages the built tools and production dependencies root-owned for the drill account", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const build = taskBlocks(tasks, /Build the kore tools/i)[0];
  const stage = taskBlocks(tasks, /Install the production dependencies/i)[0];
  const copy = taskBlocks(tasks, /Copy the built kore tools/i)[0];

  assert.ok(build, "the agent account builds the kore tools");
  assert.match(build, /runuser/);
  assert.match(build, /npm --prefix tools\/kore ci --ignore-scripts/);
  assert.match(build, /npm --prefix tools\/kore run build/);
  assert.ok(stage, "the role installs the production dependencies root-owned");
  assert.match(stage, /--omit=dev/);
  assert.match(stage, /--ignore-scripts/);
  assert.match(stage, /--prefix/);
  assert.match(stage, /\/usr\/local\/libexec\/kore-drill\/tools\/kore/);
  assert.ok(copy, "the role copies the built tools root-owned");
  assert.match(copy, /remote_src: true/);
  assert.match(
    copy,
    /dest: \/usr\/local\/libexec\/kore-drill\/tools\/kore\/dist\//,
  );
  assert.match(copy, /owner: root/);
  assert.match(copy, /^ {2}when: agents_weekly_drill_enabled$/m);
});

test("the unit starts a throwaway PostgreSQL server before the drill and stops it after, under the drill's runtime directory", async () => {
  const unit = await readRoot(SERVICE);

  assert.match(
    unit,
    /^ExecStartPre=\/usr\/local\/libexec\/kore-weekly-drill database-start$/m,
  );
  assert.match(
    unit,
    /^ExecStopPost=\/usr\/local\/libexec\/kore-weekly-drill database-stop$/m,
  );
  assert.match(unit, /^RuntimeDirectory=kore-weekly-drill$/m);
  assert.match(unit, /^Environment=PGHOST=%t\/kore-weekly-drill$/m);
  assert.match(unit, /^Environment=PGUSER=\{\{ agents_drill_user \}\}$/m);
  assert.match(unit, /^Environment=PGDATABASE=canary$/m);
});

test("the wrapper starts the server with a unix socket and peer authentication, and listens on no TCP port", async () => {
  const wrapper = await readRoot(WRAPPER);

  assert.match(wrapper, /database-start\)/);
  assert.match(wrapper, /database-stop\)/);
  assert.match(wrapper, /--auth-local=peer/);
  assert.match(wrapper, /--auth-host=reject/);
  assert.match(wrapper, /listen_addresses=''/);
  assert.match(wrapper, /-k \$RUNTIME_DIRECTORY/);
  assert.doesNotMatch(wrapper, /--auth=trust|--auth-local=trust|md5|password/);
});

test("the unit sets no cluster credential and no kubeconfig for the drill account", async () => {
  const unit = await readRoot(SERVICE);

  assert.doesNotMatch(unit, /KUBECONFIG|kubeconfig|ServiceAccount|--token/i);
  assert.doesNotMatch(unit, /EnvironmentFile/);
});

test("every drill account task and the postgres install are gated on the flag", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const blocks = taskBlocks(
    tasks,
    /drill account|PostgreSQL server|age tools/i,
  );

  assert.ok(blocks.length >= 3, "the new tasks exist");
  for (const block of blocks) {
    assert.match(
      block,
      /^ {2}when: agents_weekly_drill_enabled( and agents_local_environment\.features\['database-backups'\] \| default\(false\))?$/m,
    );
  }
});

test("the package never creates a default cluster, so the role drops no cluster that holds data", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const settings = taskBlocks(tasks, /default cluster/i)[0];
  const install = tasks.indexOf("- name: Install the PostgreSQL server");

  assert.ok(settings, "the role turns off the default cluster");
  assert.match(settings, /path: \/etc\/postgresql-common\/createcluster\.conf/);
  assert.match(settings, /line: create_main_cluster = false/);
  assert.match(
    settings,
    /^ {2}when: agents_weekly_drill_enabled and agents_local_environment\.features\['database-backups'\] \| default\(false\)$/m,
  );
  const settingsAt = tasks.indexOf(
    "- name: Keep the PostgreSQL package from creating a default cluster",
  );
  assert.ok(
    settingsAt >= 0 && settingsAt < install,
    "the setting is written before the package installs",
  );
  assert.doesNotMatch(tasks, /pg_dropcluster/);
});

test("the node install is copied root-owned into the drill directory and checked to exist", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const copy = taskBlocks(tasks, /pinned node install/i)[0];
  const check = taskBlocks(tasks, /without node/i)[0];

  assert.ok(copy, "the role copies the pinned node install");
  assert.match(copy, /--preserve=mode/);
  assert.match(copy, /\/usr\/local\/libexec\/kore-drill\/node/);
  assert.match(
    copy,
    /creates: "\/usr\/local\/libexec\/kore-drill\/node-\{\{ agents_tools\.node \}\}\/bin\/node"/,
  );
  assert.match(copy, /^ {2}when: agents_weekly_drill_enabled$/m);
  assert.ok(check, "the role refuses to continue without node");
  assert.match(check, /failed_when: not agents_drill_node\.stat\.exists/);
});

test("the age copy runs under the identity tag", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const copy = taskBlocks(tasks, /Copy the age tools/i)[0];

  assert.ok(copy, "the role copies the age tools");
  assert.match(copy, /^ {2}tags: \[kore-drill-identity\]$/m);
});
