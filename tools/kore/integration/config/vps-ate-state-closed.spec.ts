import { execFile } from "node:child_process";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { expect, test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const IMAGE =
  "debian:trixie-slim@sha256:faa19aad47c2bab02ff384beff2e98af8a452d6a089015a639b502e123d48979";

const SET_IMMUTABLE = `perl -e 'open(my $d, "<", shift) or die "open: $!"; my $flag = pack("L!", 0x10); ioctl($d, 0x40086602, $flag) or die "ioctl: $!"'`;

interface Task {
  readonly "ansible.builtin.command"?: { readonly argv: string[] };
  readonly block?: Task[];
}

async function writeCheckOfTheRole(): Promise<string> {
  const path = "infra/hosts/vps/roles/ate-state/tasks/lock.yaml";
  const tasks = parse(
    await fs.readFile(join(await findRoot(), path), "utf8"),
  ) as Task[];
  const argv = tasks
    .flatMap((task) => [task, ...(task.block ?? [])])
    .map((task) => task["ansible.builtin.command"]?.argv)
    .find((found) => found?.[0] === "test")!;
  return argv.join(" ").replace("{{ ate_state_dir }}", "/t/ate");
}

async function asRootInAContainer(
  script: readonly string[],
): Promise<string[]> {
  const dir = await fs.mkdtemp(join(tmpdir(), "ate-closed-"));
  const idFile = join(dir, "id");
  const docker = promisify(execFile);
  try {
    const { stdout } = await docker("docker", [
      "run",
      "--rm",
      `--cidfile=${idFile}`,
      "--network=none",
      "--cap-add=LINUX_IMMUTABLE",
      "--cap-add=SYS_ADMIN",
      "--security-opt=apparmor=unconfined",
      "--tmpfs=/t",
      "--user=0",
      IMAGE,
      "sh",
      "-c",
      script.join("\n"),
    ]);
    return stdout.trim().split("\n");
  } finally {
    const id = await fs.readFile(idFile, "utf8").catch(() => "");
    if (id) {
      await docker("docker", ["rm", "-f", id]).catch(() => undefined);
    }
    await fs.rm(dir, { recursive: true, force: true });
  }
}

test("as root, atelet cannot write into the locked directory until a filesystem covers it", async () => {
  const writable = await writeCheckOfTheRole();
  const lines = await asRootInAContainer([
    "set -eu",
    "mkdir /t/ate",
    `${writable} && echo writable-before-the-lock`,
    `${SET_IMMUTABLE} /t/ate`,
    "if mkdir /t/ate/image-cache 2>/dev/null; then echo wrote-a-directory; fi",
    "if touch /t/ate/worker-support.sock 2>/dev/null; then echo wrote-a-file; fi",
    `if ${writable}; then echo writable-after-the-lock; fi`,
    "echo locked",
    "mount -t tmpfs tmpfs /t/ate",
    "mkdir /t/ate/image-cache",
    "echo wrote-on-the-filesystem",
  ]);
  expect(lines).toEqual([
    "writable-before-the-lock",
    "locked",
    "wrote-on-the-filesystem",
  ]);
}, 180_000);
