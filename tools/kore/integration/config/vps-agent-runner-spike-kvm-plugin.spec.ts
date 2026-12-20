import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { test } from "vitest";
import { parse } from "yaml";
import { findRoot } from "../../src/config/index.js";

const ROLE = "infra/hosts/vps/roles/agent-runner-spike";
const DEFAULTS_FILE = `${ROLE}/defaults/main.yaml`;
const TASKS_FILE = `${ROLE}/tasks/main.yaml`;
const TEMPLATE_NAME = "kvm-device-plugin.yaml.j2";
const TEMPLATE_FILE = `${ROLE}/templates/${TEMPLATE_NAME}`;
const IMAGE_VARIABLE = "agent_runner_spike_kvm_plugin_image";
const IMAGE_PLACEHOLDER = `{{ ${IMAGE_VARIABLE} }}`;
const DIGEST =
  "sha256:6c3365006b4319e95ee76fd3bf0fab3230262843d4b6643575533b407756c598";
const IMAGE = `ghcr.io/squat/generic-device-plugin:0.3.0@${DIGEST}`;
const TEMPLATE_LOOKUP = `{{ lookup('ansible.builtin.template', '${TEMPLATE_NAME}') }}`;
const APPLY_AFTER = "Apply the objects of the spike access";
const REMOVE_AFTER =
  "Remove the objects of the spike access when the access is off and k3s exists";
const ACCESS_GUARD = "agent_runner_spike_access | bool";
const REMOVAL_GUARD =
  "agent_runner_spike_access_remove | bool and not (agent_runner_spike_access | bool) and spike_k3s_binary.stat.exists";
const DEVICE_PLUGIN_PATH = "/var/lib/kubelet/device-plugins";
const DEV_PATH = "/dev";
const KVM_PATH = "/dev/kvm";

interface Task {
  readonly name?: string;
  readonly when?: string;
  readonly "ansible.builtin.command"?: {
    readonly cmd?: string;
    readonly stdin?: string;
  };
}

interface VolumeMount {
  readonly name: string;
  readonly mountPath: string;
  readonly readOnly?: boolean;
}

interface Volume {
  readonly name: string;
  readonly hostPath?: { readonly path: string; readonly type: string };
}

interface Container {
  readonly name: string;
  readonly image: string;
  readonly args: readonly string[];
  readonly ports: readonly unknown[];
  readonly resources: unknown;
  readonly securityContext: {
    readonly privileged?: boolean;
    readonly allowPrivilegeEscalation?: boolean;
    readonly readOnlyRootFilesystem?: boolean;
    readonly capabilities?: {
      readonly drop?: readonly string[];
      readonly add?: readonly string[];
    };
    readonly seccompProfile?: unknown;
  };
  readonly volumeMounts: readonly VolumeMount[];
}

interface DaemonSet {
  readonly apiVersion: string;
  readonly kind: string;
  readonly metadata: { readonly name: string; readonly namespace: string };
  readonly spec: {
    readonly updateStrategy: { readonly type: string };
    readonly template: {
      readonly spec: {
        readonly automountServiceAccountToken?: boolean;
        readonly priorityClassName?: string;
        readonly hostNetwork?: boolean;
        readonly hostPID?: boolean;
        readonly hostIPC?: boolean;
        readonly tolerations?: unknown;
        readonly containers: readonly Container[];
        readonly volumes: readonly Volume[];
      };
    };
  };
}

async function readRepoFile(path: string): Promise<string> {
  const root = await findRoot();
  const file = join(root, path);
  assert.ok(
    existsSync(file),
    `${path} needs to exist; it holds the DaemonSet of the KVM device plugin, with the image of ${IMAGE_VARIABLE}`,
  );
  return readFile(file, "utf8");
}

async function readTasks(): Promise<Task[]> {
  const value: unknown = parse(await readRepoFile(TASKS_FILE));
  assert.ok(
    Array.isArray(value),
    `${TASKS_FILE} must hold a YAML list, with one item per line that starts with a dash`,
  );
  return value as Task[];
}

async function readDefaults(): Promise<Record<string, unknown>> {
  const value: unknown = parse(await readRepoFile(DEFAULTS_FILE));
  assert.ok(
    value !== null && typeof value === "object" && !Array.isArray(value),
    `${DEFAULTS_FILE} must hold a YAML mapping of role variables`,
  );
  return value as Record<string, unknown>;
}

async function renderDaemonSet(): Promise<DaemonSet> {
  const defaults = await readDefaults();
  const image = defaults[IMAGE_VARIABLE];
  assert.equal(
    typeof image,
    "string",
    `${DEFAULTS_FILE} needs ${IMAGE_VARIABLE}, the image of the KVM device plugin`,
  );
  const template = await readRepoFile(TEMPLATE_FILE);
  const rendered = template.split(IMAGE_PLACEHOLDER).join(String(image));
  assert.ok(
    !rendered.includes("{{"),
    `${TEMPLATE_FILE} may use only the variable ${IMAGE_VARIABLE}; the spec renders no other variable`,
  );
  return parse(rendered) as DaemonSet;
}

function containerOf(daemonSet: DaemonSet): Container {
  const containers = daemonSet.spec.template.spec.containers;
  assert.equal(containers.length, 1, "the DaemonSet has one container");
  const [container] = containers;
  assert.ok(container, "the DaemonSet has one container");
  return container;
}

function taskIndex(tasks: readonly Task[], name: string): number {
  const index = tasks.findIndex((task) => task.name === name);
  assert.ok(index >= 0, `${TASKS_FILE} needs the task "${name}"`);
  return index;
}

test("the template holds one DaemonSet, generic-device-plugin, in kube-system", async () => {
  const daemonSet = await renderDaemonSet();
  assert.equal(daemonSet.apiVersion, "apps/v1");
  assert.equal(daemonSet.kind, "DaemonSet");
  assert.equal(daemonSet.metadata.name, "generic-device-plugin");
  assert.equal(daemonSet.metadata.namespace, "kube-system");
});

test("the image is the squat plugin at tag 0.3.0, pinned to exactly the digest of the brief, through the default variable", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults[IMAGE_VARIABLE], IMAGE);
  const template = await readRepoFile(TEMPLATE_FILE);
  assert.ok(
    template
      .split("\n")
      .some((line) => line.trim() === `image: "${IMAGE_PLACEHOLDER}"`),
    `${TEMPLATE_FILE} needs the line image: "${IMAGE_PLACEHOLDER}", so the digest comes from the default variable`,
  );
  const daemonSet = await renderDaemonSet();
  const container = containerOf(daemonSet);
  assert.equal(container.image, IMAGE);
  assert.match(
    container.image,
    /^ghcr\.io\/squat\/generic-device-plugin:0\.3\.0@sha256:[0-9a-f]{64}$/,
  );
  assert.equal(container.image.split("@")[1], DIGEST);
});

test("the plugin config lists only /dev/kvm: one device, one group, one path, and no other device", async () => {
  const container = containerOf(await renderDaemonSet());
  assert.equal(
    container.args.length,
    2,
    "the args are --device and one device text",
  );
  assert.equal(container.args[0], "--device");
  assert.deepEqual(parse(container.args[1] ?? ""), {
    name: "kvm",
    groups: [{ paths: [{ path: "/dev/kvm" }] }],
  });
});

test("the container runs without privilege: no privileged flag, every capability dropped, a read-only root file system, RuntimeDefault seccomp", async () => {
  const { securityContext } = containerOf(await renderDaemonSet());
  assert.ok(
    securityContext.privileged === undefined ||
      securityContext.privileged === false,
    "privileged is absent or false",
  );
  assert.equal(securityContext.allowPrivilegeEscalation, false);
  assert.equal(securityContext.readOnlyRootFilesystem, true);
  assert.deepEqual(securityContext.capabilities, { drop: ["ALL"] });
  assert.deepEqual(securityContext.seccompProfile, { type: "RuntimeDefault" });
});

test("the pod has no host network, no host PID namespace and no host IPC namespace", async () => {
  const spec = (await renderDaemonSet()).spec.template.spec;
  assert.ok(
    spec.hostNetwork === undefined || spec.hostNetwork === false,
    "hostNetwork is absent or false",
  );
  assert.ok(
    spec.hostPID === undefined || spec.hostPID === false,
    "hostPID is absent or false",
  );
  assert.ok(
    spec.hostIPC === undefined || spec.hostIPC === false,
    "hostIPC is absent or false",
  );
});

test("the pod mounts no host /dev, so the container keeps its own /dev, where runc creates the termination log", async () => {
  const daemonSet = await renderDaemonSet();
  const spec = daemonSet.spec.template.spec;
  assert.ok(
    spec.volumes.every((volume) => volume.hostPath?.path !== DEV_PATH),
    `${TEMPLATE_FILE} must not mount the host ${DEV_PATH} directory`,
  );
  assert.ok(
    containerOf(daemonSet).volumeMounts.every(
      (mount) => mount.mountPath !== DEV_PATH,
    ),
    `${TEMPLATE_FILE} must not mount anything at ${DEV_PATH}`,
  );
});

test("the pod mounts exactly one device file, /dev/kvm, as a CharDevice host path, read-only, at /dev/kvm", async () => {
  const daemonSet = await renderDaemonSet();
  const spec = daemonSet.spec.template.spec;
  const devices = spec.volumes.filter(
    (volume) => volume.hostPath?.type === "CharDevice",
  );
  assert.deepEqual(devices, [
    { name: "kvm", hostPath: { path: KVM_PATH, type: "CharDevice" } },
  ]);
  assert.deepEqual(
    containerOf(daemonSet).volumeMounts.filter(
      (mount) => mount.mountPath === KVM_PATH,
    ),
    [{ name: "kvm", mountPath: KVM_PATH, readOnly: true }],
  );
});

test("the device-plugins directory is the only other host path, and it stays writable", async () => {
  const daemonSet = await renderDaemonSet();
  const spec = daemonSet.spec.template.spec;
  const directories = spec.volumes.filter(
    (volume) => volume.hostPath?.type !== "CharDevice",
  );
  assert.deepEqual(directories, [
    {
      name: "device-plugin",
      hostPath: { path: DEVICE_PLUGIN_PATH, type: "Directory" },
    },
  ]);
  assert.deepEqual(containerOf(daemonSet).volumeMounts, [
    { name: "device-plugin", mountPath: DEVICE_PLUGIN_PATH },
    { name: "kvm", mountPath: KVM_PATH, readOnly: true },
  ]);
});

test("the pod takes no service account token, no tolerations, and runs at system-node-critical priority", async () => {
  const spec = (await renderDaemonSet()).spec.template.spec;
  assert.equal(spec.automountServiceAccountToken, false);
  assert.equal(spec.priorityClassName, "system-node-critical");
  assert.equal(spec.tolerations, undefined);
});

test("the container asks for the small requests and limits of the brief, serves on port 8080 named http, and the DaemonSet rolls its update", async () => {
  const daemonSet = await renderDaemonSet();
  const container = containerOf(daemonSet);
  assert.deepEqual(container.resources, {
    requests: { cpu: "50m", memory: "10Mi" },
    limits: { cpu: "50m", memory: "20Mi" },
  });
  assert.deepEqual(container.ports, [{ name: "http", containerPort: 8080 }]);
  assert.deepEqual(daemonSet.spec.updateStrategy, { type: "RollingUpdate" });
});

test("the apply task sends the template to k3s kubectl apply right after the access apply, only when the access flag is on", async () => {
  const tasks = await readTasks();
  const task = tasks[taskIndex(tasks, APPLY_AFTER) + 1];
  assert.ok(task, `${TASKS_FILE} needs a task right after "${APPLY_AFTER}"`);
  assert.equal(task["ansible.builtin.command"]?.cmd, "k3s kubectl apply -f -");
  assert.equal(task["ansible.builtin.command"]?.stdin, TEMPLATE_LOOKUP);
  assert.equal(task.when, ACCESS_GUARD);
});

test("the removal task deletes the same template right after the access removal, under the same condition", async () => {
  const tasks = await readTasks();
  const removal = tasks[taskIndex(tasks, REMOVE_AFTER)];
  assert.equal(removal?.when, REMOVAL_GUARD);
  const task = tasks[taskIndex(tasks, REMOVE_AFTER) + 1];
  assert.ok(task, `${TASKS_FILE} needs a task right after "${REMOVE_AFTER}"`);
  assert.equal(
    task["ansible.builtin.command"]?.cmd,
    "k3s kubectl delete -f - --ignore-not-found",
  );
  assert.equal(task["ansible.builtin.command"]?.stdin, TEMPLATE_LOOKUP);
  assert.equal(task.when, removal?.when);
});

test("a run with every variable at its default runs neither plugin task, because the access flag and the removal flag default to false", async () => {
  const defaults = await readDefaults();
  assert.equal(defaults.agent_runner_spike_access, false);
  assert.equal(defaults.agent_runner_spike_access_remove, false);
});
