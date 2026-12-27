import { spawnSync } from "node:child_process";
import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  rm,
  writeFile,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  SCRIPT_TEMPLATE,
  readDefaults,
  readText,
  renderText,
} from "./vps-agent-runner-spike-devmapper-support.js";

export interface Sandbox {
  readonly root: string;
  readonly dir: string;
  readonly state: string;
  readonly script: string;
  readonly small: Record<string, string>;
  run(): Run;
  calls(): Promise<string[]>;
  cleanup(): Promise<void>;
}

export interface Run {
  readonly status: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

const LOSETUP_STUB = [
  "#!/bin/sh",
  'echo "losetup $*" >> "$STUB_STATE/calls"',
  'case "$1" in',
  "  --associated)",
  `    key=$(printf '%s' "$2" | tr '/' '_')`,
  '    if [ -f "$STUB_STATE/loop.$key" ]; then cat "$STUB_STATE/loop.$key"; fi',
  "    ;;",
  "  --find)",
  `    key=$(printf '%s' "$3" | tr '/' '_')`,
  '    count=$(ls "$STUB_STATE" | grep -c "^loop\\.")',
  '    echo "/dev/stub-loop$((count + 10))" | tee "$STUB_STATE/loop.$key"',
  "    ;;",
  "  *)",
  "    exit 64",
  "    ;;",
  "esac",
  "",
].join("\n");

const DMSETUP_STUB = [
  "#!/bin/sh",
  'echo "dmsetup $*" >> "$STUB_STATE/calls"',
  'case "$1" in',
  "  info)",
  '    [ -f "$STUB_STATE/pool.$2" ]',
  "    ;;",
  "  create)",
  '    printf \'%s\' "$4" > "$STUB_STATE/pool.$2"',
  "    ;;",
  "  *)",
  "    exit 64",
  "    ;;",
  "esac",
  "",
].join("\n");

export async function makeSandbox(
  sizes: { data: string; metadata: string } = { data: "8M", metadata: "1M" },
): Promise<Sandbox> {
  const root = await mkdtemp(join(tmpdir(), "devmapper-spec-"));
  const bin = join(root, "bin");
  const state = join(root, "state");
  const dir = join(root, "devmapper");
  await mkdir(bin);
  await mkdir(state);
  for (const [name, body] of [
    ["losetup", LOSETUP_STUB],
    ["dmsetup", DMSETUP_STUB],
  ] as const) {
    await writeFile(join(bin, name), body);
    await chmod(join(bin, name), 0o755);
  }
  const defaults = await readDefaults();
  const small = {
    agent_runner_spike_devmapper_dir: dir,
    agent_runner_spike_devmapper_data_size: sizes.data,
    agent_runner_spike_devmapper_metadata_size: sizes.metadata,
  };
  const script = join(root, "devmapper.sh");
  await writeFile(
    script,
    renderText(await readText(SCRIPT_TEMPLATE), defaults, small),
  );
  await chmod(script, 0o755);
  const path = `${bin}:${process.env.PATH ?? ""}`;
  return {
    root,
    dir,
    state,
    script,
    small,
    run: () => {
      const result = spawnSync("/bin/bash", [script], {
        encoding: "utf8",
        env: { PATH: path, STUB_STATE: state },
      });
      return {
        status: result.status,
        stdout: result.stdout,
        stderr: result.stderr,
      };
    },
    calls: async () => {
      const text = await readFile(join(state, "calls"), "utf8").catch(() => "");
      return text.split("\n").filter((line) => line !== "");
    },
    cleanup: () => rm(root, { recursive: true, force: true }),
  };
}
