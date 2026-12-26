import * as fs from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";
import { removeScratch, scratchHost } from "./vps-ate-state-support.js";

vi.setConfig({ testTimeout: 120_000 });
afterEach(removeScratch);

const incus = `case "$1 $2 $3" in
"storage volume show") [ -e "$S/volume-$5" ]; exit ;;
"storage volume create")
  [ -e "$S/pool-full" ] && echo "not enough space in the pool" >&2 && exit 1
  echo "$*" >> "$S/calls"; touch "$S/volume-$5"; exit 0 ;;
"config device list") [ -e "$S/no-vm" ] && exit 1; cat "$S/devices-$4" 2>/dev/null; exit 0 ;;
"config device add")
  [ -e "$S/attach-fails" ] && echo "hotplug refused" >&2 && exit 1
  echo "$*" >> "$S/calls"; echo "$5" >> "$S/devices-$4"; exit 0 ;;
esac
[ "$1" = info ] && [ -e "$S/no-vm" ] && echo "Error: Failed to fetch instance: Instance not found" >&2 && exit 1
[ "$1" = list ] && echo RUNNING
exit 0`;

const create =
  "storage volume create default kore-nonprod-atestate --type=block size=10GiB";
const attach =
  "config device add kore-nonprod atestate disk pool=default source=kore-nonprod-atestate";

async function vmHost() {
  const node = await scratchHost({ incus });
  const role = join(await findRoot(), "infra/hosts/vps/roles/epyc-vms");
  await fs.cp(role, node.path("roles/epyc-vms"), { recursive: true });
  await node.write("key.pub", "ssh-ed25519 public-part");
  await node.write(
    "play.yaml",
    `- hosts: localhost
  gather_facts: false
  vars_files: [roles/epyc-vms/defaults/main.yaml]
  tasks:
    - ansible.builtin.include_role:
        name: epyc-vms
        tasks_from: vm
      loop: "{{ epyc_vms }}"
      loop_control:
        loop_var: vm
`,
  );
  const vars = { epyc_vms_ssh_pubkey_file: node.path("key.pub") };
  return { ...node, run: (check = false) => node.play(vars, check) };
}

test("converging the VMs gives kore-nonprod alone a 10 GiB block volume as its second disk", async () => {
  const node = await vmHost();
  const result = await node.run();
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([create, attach]);
});

test("a second run makes and attaches nothing again", async () => {
  const node = await vmHost();
  await node.run();
  const result = await node.run();
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([create, attach]);
});

test("a volume that is left from an earlier VM is attached and not made again", async () => {
  const node = await vmHost();
  await node.write("volume-kore-nonprod-atestate", "");
  const result = await node.run();
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([attach]);
});

test("a volume that the pool cannot hold stops the run and names the command that shows the free space", async () => {
  const node = await vmHost();
  await node.write("pool-full", "");
  const result = await node.run();
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch("The state disk of kore-nonprod is not made");
  expect(result.output).toMatch("not enough space in the pool");
  expect(result.output).toMatch("Run `lvs` on kore-epyc");
  expect(await node.calls()).toEqual([]);
});

test("an attach that fails stops the run and names the command that shows why", async () => {
  const node = await vmHost();
  await node.write("attach-fails", "");
  const result = await node.run();
  expect(result.code).not.toBe(0);
  expect(result.output).toMatch(
    "The state disk of kore-nonprod is not attached",
  );
  expect(result.output).toMatch("hotplug refused");
  expect(result.output).toMatch("Run `incus info --show-log kore-nonprod`");
  expect(result.output).not.toMatch("lvs");
  expect(await node.calls()).toEqual([create]);
});

test.each([
  ["a VM that exists", ""],
  ["a host with no VM yet", "no-vm"],
])("check mode makes and attaches nothing on %s", async (_, missing) => {
  const node = await vmHost();
  if (missing) {
    await node.write(missing, "");
  }
  const result = await node.run(true);
  expect(result.code, result.output).toBe(0);
  expect(await node.calls()).toEqual([]);
});

interface VmDefaults {
  epyc_vms: { name: string; state_disk?: string }[];
}

interface Inventory {
  all: { hosts: Record<string, Record<string, unknown> | null> };
}

async function hostsFile<T>(name: string): Promise<T> {
  const path = join(await findRoot(), "infra/hosts/vps", name);
  return parse(await fs.readFile(path, "utf8")) as T;
}

test("the VM with the state volume is the one VM that gets a disk, and it mounts that disk", async () => {
  const { epyc_vms: vms } = await hostsFile<VmDefaults>(
    "roles/epyc-vms/defaults/main.yaml",
  );
  const { hosts } = (await hostsFile<Inventory>("inventory.yaml")).all;
  const withVolume = Object.keys(hosts).filter(
    (name) => hosts[name]?.["ate_state_volume"] === true,
  );
  expect(withVolume).toEqual(["kore-nonprod"]);
  expect(
    vms.filter((vm) => vm.state_disk).map((vm) => [vm.name, vm.state_disk]),
  ).toEqual([["kore-nonprod", "10GiB"]]);
  expect(hosts["kore-nonprod"]!["ate_state_device"]).toBe(
    "/dev/disk/by-id/scsi-0QEMU_QEMU_HARDDISK_incus_atestate",
  );
});
