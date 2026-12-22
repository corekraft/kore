import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { promisify } from "node:util";
import { findRoot } from "../../src/config/index.js";

export const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
export const FLAG = "agent_runner_spike_krun";
export const INSTALL = { [FLAG]: true };
export const UNDO = { [`${FLAG}_remove`]: true };
const RESTART = "k3s restart";
const PLAY =
  "- hosts: localhost\n  gather_facts: false\n  roles: [agent-runner-spike]\n";

const FAKES = {
  mv: `[ -z "$FAKE_MOVE_FAILS" ] || { echo "mv: cannot move" >&2; exit 1; }
exec /bin/mv "$@"`,
  docker: `echo "docker $*" >> "$FAKE/log"
if [ "$1" = run ]; then
  [ -z "$FAKE_BUILD_FAILS" ] || { echo "error: could not compile libkrun" >&2; exit 101; }
  [ -z "$FAKE_BUILD_SILENT" ] || exit 1
  out=$(printf '%s\\n' "$@" | sed -n 's|:/tmp/krun/out$||p')
  mkdir -p "$out/bin"
  features=+LIBKRUN
  [ -z "$FAKE_NO_LIBKRUN" ] || features=
  printf '#!/bin/sh\\necho "+SYSTEMD %s"\\n' "$features" > "$out/bin/krun"
  chmod 755 "$out/bin/krun"
  touch "$FAKE/image"
else
  [ -z "$FAKE_DOCKER_DOWN" ] || { echo "Cannot connect to the Docker daemon" >&2; exit 1; }
  [ -e "$FAKE/image" ] || { echo "Error: No such image" >&2; exit 1; }
  rm "$FAKE/image"
fi`,
  k3s: `echo "k3s $*" >> "$FAKE/log"
case "$*" in
  "kubectl diff"*) cat > /dev/null; [ -e "$FAKE/class" ] || exit 1 ;;
  "kubectl apply"*) cat > "$FAKE/stdin"; [ -z "$FAKE_APPLY_FAILS" ] || exit 1; [ -e "$FAKE/class" ] && echo unchanged || echo created; /bin/mv "$FAKE/stdin" "$FAKE/class" ;;
  "kubectl get pods"*) echo "$FAKE_PODS" ;;
  "kubectl delete"*) [ ! -e "$FAKE/class" ] || { rm "$FAKE/class"; echo deleted; } ;;
esac`,
};

const scratch: string[] = [];

export async function removeHosts() {
  for (const dir of scratch.splice(0)) {
    await fs.rm(dir, { recursive: true, force: true });
  }
}

async function rewrite(file: string, from: RegExp, to: string) {
  const text = await fs.readFile(file, "utf8");
  await fs.writeFile(file, text.replace(from, to));
}

interface Options {
  readonly env?: Readonly<Record<string, string>>;
  readonly check?: boolean;
}

async function playbook(
  dir: string,
  vars: object,
  { env = {}, check = false }: Options,
) {
  await fs.writeFile(join(dir, "log"), "");
  const args = ["-i", "localhost,", "-c", "local", join(dir, "play.yaml")];
  args.push("-e", JSON.stringify(vars));
  const result = await promisify(execFile)(
    "ansible-playbook",
    check ? [...args, "--check"] : args,
    {
      env: {
        ...process.env,
        ...env,
        FAKE: dir,
        PATH: `${join(dir, "bin")}${delimiter}${process.env["PATH"]}`,
        ANSIBLE_ROLES_PATH: join(dir, "roles"),
      },
    },
  ).then(
    ({ stdout }) => ({ code: 0, output: stdout }),
    (error: { code: number; stdout: string }) => ({
      code: error.code,
      output: error.stdout,
    }),
  );
  const log = await fs.readFile(join(dir, "log"), "utf8");
  const calls = log.split("\n").slice(0, -1);
  const builds = calls.filter((call) => call.startsWith("docker run"));
  const restarts = calls.filter((call) => call === RESTART).length;
  const changed = /changed=(\d+)/.exec(result.output)?.[1];
  return { ...result, calls, builds, restarts, changed };
}

export async function host() {
  const dir = await fs.mkdtemp(join(tmpdir(), "krun-"));
  scratch.push(dir);
  const role = join(dir, "roles/agent-runner-spike");
  await fs.cp(join(await findRoot(), ROLE), role, { recursive: true });
  for (const file of await fs.readdir(join(role, "tasks"))) {
    const tasks = join(role, "tasks", file);
    await rewrite(tasks, /^ +(owner|group): root\n/gm, "");
    await rewrite(tasks, /\/usr\/local\/bin\/k3s/g, join(dir, "k3s-installed"));
  }
  await rewrite(
    join(role, "handlers/main.yaml"),
    /ansible\.builtin\.service:\n.*\n.*restarted/,
    "ansible.builtin.command: k3s restart",
  );
  await fs.mkdir(join(dir, "bin"));
  await fs.mkdir(join(dir, "opt"));
  for (const [name, script] of Object.entries(FAKES)) {
    const path = join(dir, "bin", name);
    await fs.writeFile(path, `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  }
  await fs.writeFile(join(dir, "play.yaml"), PLAY);
  await fs.writeFile(join(dir, "kvm"), "");
  await fs.writeFile(join(dir, "k3s-installed"), "");
  const sources = await Promise.all(
    ["crun.tar.gz", "libkrun.tar.gz", "libkrunfw.tgz"].map(async (file) => {
      await fs.writeFile(join(dir, file), file);
      const sha256 = createHash("sha256").update(file).digest("hex");
      return { file, url: `file://${join(dir, file)}`, sha256 };
    }),
  );
  const paths = {
    prefix: join(dir, "opt/krun"),
    cache: join(dir, "cache"),
    dropin: join(dir, "containerd/16-krun.toml"),
  };
  const vars = {
    [`${FLAG}_sources`]: sources,
    [`${FLAG}_prefix`]: paths.prefix,
    [`${FLAG}_cache_dir`]: paths.cache,
    [`${FLAG}_kvm_device`]: join(dir, "kvm"),
    agent_runner_spike_dropin_dir: join(dir, "containerd"),
  };
  const converge = (flags: object, options: Options = {}) =>
    playbook(dir, { ...vars, ...flags }, options);
  const exists = (path: string) =>
    fs.access(path).then(
      () => true,
      () => false,
    );
  return { dir, paths, sources, converge, exists };
}
