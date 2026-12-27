import assert from "node:assert/strict";
import { test } from "vitest";
import { readRoot, role } from "./vps-agents-delivery-support.js";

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
    /^agents_weekly_drill_enabled: "\{\{ agents_loop_host and agents_database_backups_enabled \}\}"$/m,
  );
});

test("the setup gate reads the drill-setup flag on the loop host, so the drill account and its tools are set up with that flag alone", async () => {
  const defaults = await readRoot(`${role}/defaults/main.yaml`);
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const tagged = tasks
    .split(/^- name: /m)
    .filter((block) => /^ {2}tags: \[kore-drill-identity\]$/m.test(block));

  assert.match(
    defaults,
    /^agents_drill_setup_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['drill-setup'\] \| default\(false\) \}\}"$/m,
  );
  assert.ok(
    tagged.length >= 10,
    "the setup tasks carry the kore-drill-identity tag",
  );
  for (const block of tagged) {
    assert.match(
      block,
      /^ {2}when: agents_drill_setup_enabled(?=$| and )/m,
      `the tagged task "${block.split("\n")[0]}" is gated on the setup gate`,
    );
    assert.doesNotMatch(
      block,
      /features\[/,
      `the tagged task "${block.split("\n")[0]}" names no feature flag`,
    );
  }
});

test("the role creates the drill account as a system account with its own home, no login shell and no docker group", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const block = taskBlocks(tasks, /create the drill account/i)[0];

  assert.ok(block, "the role has the task that creates the drill account");
  assert.match(block, /^ {2}when: agents_drill_setup_enabled$/m);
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

test("the role installs the PostgreSQL server package the throwaway drill server needs, only while the setup gate is on", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const block = taskBlocks(tasks, /PostgreSQL server/i)[0];

  assert.ok(block, "the role has the task that installs PostgreSQL");
  assert.match(block, /^ {2}when: agents_drill_setup_enabled$/m);
  assert.match(block, /ansible\.builtin\.apt:/);
  assert.match(block, /name: "postgresql-\{\{ agents_postgres_version \}\}"/);
});

test("the role copies the age tools into a root-owned directory the drill account can run, not the agent's home", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const copy = taskBlocks(tasks, /age tools/i)[0];

  assert.ok(copy, "the role has the task that copies the age tools");
  assert.match(
    copy,
    /^ {2}when: agents_drill_setup_enabled and not ansible_check_mode$/m,
  );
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

test("every setup task for the drill account and its PostgreSQL server is gated on the setup gate", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const blocks = taskBlocks(
    tasks,
    /drill account|PostgreSQL server|age tools/i,
  );

  assert.ok(blocks.length >= 3, "the new tasks exist");
  for (const block of blocks) {
    assert.match(
      block,
      /^ {2}when: agents_drill_setup_enabled( and not ansible_check_mode)?$/m,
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
  assert.match(settings, /^ {2}when: agents_drill_setup_enabled$/m);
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
  assert.match(copy, /cp -R --preserve=mode/);
  assert.match(
    copy,
    /kore-drill\/node-\{\{ agents_tools\.node \}\}\.partial"\s*\n?\s*&& mv/,
    "the copy lands in a partial directory",
  );
  assert.match(
    copy,
    /&& mv\s+"\/usr\/local\/libexec\/kore-drill\/node-\{\{ agents_tools\.node \}\}\.partial"\s+"\/usr\/local\/libexec\/kore-drill\/node-\{\{ agents_tools\.node \}\}"/,
    "the partial directory is renamed into place only after the copy completes",
  );
  assert.match(
    copy,
    /creates: "\/usr\/local\/libexec\/kore-drill\/node-\{\{ agents_tools\.node \}\}\/bin\/node"/,
  );
  assert.match(copy, /^ {2}when: agents_drill_setup_enabled$/m);
  assert.ok(check, "the role refuses to continue without node");
  assert.match(check, /ansible\.builtin\.assert:/);
  assert.match(check, /- agents_drill_node\.stat\.exists/);
});

test("the age copy runs under the identity tag", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const copy = taskBlocks(tasks, /Copy the age tools/i)[0];

  assert.ok(copy, "the role copies the age tools");
  assert.match(copy, /^ {2}tags: \[kore-drill-identity\]$/m);
});

test("the node copy checks the agent account's pinned install first and names the fix, and the refusal is skipped in check mode", async () => {
  const tasks = await readRoot(`${role}/tasks/main.yaml`);
  const source = taskBlocks(tasks, /pinned node to copy/i)[0];
  const refuse = taskBlocks(tasks, /without the pinned install/i)[0];
  const refusal = taskBlocks(tasks, /without node in the root-owned/i)[0];

  assert.ok(
    source,
    "the role looks for the agent account's node before it copies",
  );
  assert.match(
    source,
    /path: "\{\{ agents_drill_agent_node_dir \}\}\/bin\/node"/,
  );
  assert.match(source, /check_mode: false/);
  assert.ok(refuse, "the role refuses without the agent account's node");
  assert.match(
    refuse,
    /Install node \{\{ agents_tools\.node \}\} for the agent account with mise, then run this role again\./,
  );
  assert.ok(
    refusal,
    "the role refuses without node in the root-owned directory",
  );
  assert.match(refusal, /that:\n {6}- agents_drill_node\.stat\.exists/);
  assert.match(
    refusal,
    /when: agents_drill_setup_enabled and not ansible_check_mode/,
  );
});
