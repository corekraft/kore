import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { loadRepository } from "../../src/config/index.js";
import {
  ctx,
  fakes,
  FAKE_IDENTITY,
  FAKE_RECIPIENT,
  files,
  LOCAL_RECIPIENT,
  outside,
  run,
  useNightlySandbox,
} from "../../src/testing/index.js";

useNightlySandbox();

const facts = () => readFileSync(outside("facts"), "utf8");

test("the scratch overlay exists before the first local up and is gone after cleanup", () => {
  const { status } = run(["test:live:a"]);
  expect(status).toBe(0);
  expect(facts()).toMatch(/^kore local up .*overlay=present$/m);
  expect(existsSync(join(ctx.repo, "infra/environments/nightly"))).toBe(false);
});

test("the scratch overlay has its own environment, cluster and context, and the committed local overlay is untouched", () => {
  const before = readFileSync(
    join(ctx.repo, "infra/environments/local/environment.yaml"),
    "utf8",
  );
  const secret = readFileSync(
    join(ctx.repo, "infra/environments/local/secrets/sops-canary.enc.yaml"),
    "utf8",
  );
  let overlay = "";
  const { status } = run(["test:live:a"], [], {
    KORE_NIGHTLY_KORE: `${join(ctx.dir, "snapshot.sh")}`,
  });
  expect(status).toBe(1);
  overlay = readFileSync(outside("overlay-environment"), "utf8");
  expect(overlay).toContain('"name": "nightly"');
  expect(overlay).toContain('"kubeContext": "k3d-kore-nightly"');
  expect(overlay).toContain('"clusterName": "kore-nightly"');
  expect(
    readFileSync(
      join(ctx.repo, "infra/environments/local/environment.yaml"),
      "utf8",
    ),
  ).toBe(before);
  expect(
    readFileSync(
      join(ctx.repo, "infra/environments/local/secrets/sops-canary.enc.yaml"),
      "utf8",
    ),
  ).toBe(secret);
});

test("the scratch overlay's collector stamps its own environment and cluster, not local's", () => {
  const { status } = run(["test:live:a"], [], {
    KORE_NIGHTLY_KORE: `${join(ctx.dir, "snapshot.sh")}`,
  });
  expect(status).toBe(1);
  const collector = readFileSync(outside("overlay-collector"), "utf8");
  expect(collector).toContain('"value": "kore-nightly"');
  expect(collector).toContain('"value": "nightly"');
  expect(collector).not.toContain('"value": "local"');
  expect(collector).not.toContain('"value": "kore-local"');
});

test("the scratch environment reads its own values files, so the collector's stamp is the one deployed", () => {
  const { status } = run(["test:live:a"], [], {
    KORE_NIGHTLY_KORE: `${join(ctx.dir, "snapshot.sh")}`,
  });
  expect(status).toBe(1);
  const overlay = readFileSync(outside("overlay-environment"), "utf8");
  expect(overlay).toContain(
    '"otel-collector": ["infra/environments/nightly/values/otel-collector.yaml"]',
  );
  expect(overlay).not.toContain("infra/environments/local/");
});

test("the overlay's secrets are encrypted to a fresh recipient, never the owner's", () => {
  const { status } = run(["test:live:a"], [], {
    KORE_NIGHTLY_KORE: `${join(ctx.dir, "snapshot.sh")}`,
  });
  expect(status).toBe(1);
  const sopsConfig = readFileSync(outside("overlay-sops-yaml"), "utf8");
  expect(sopsConfig).toContain(FAKE_RECIPIENT);
  expect(sopsConfig).not.toContain(LOCAL_RECIPIENT);
  const canary = readFileSync(outside("overlay-canary"), "utf8");
  expect(canary).toContain(FAKE_RECIPIENT);
  expect(canary).not.toContain(LOCAL_RECIPIENT);
  expect(readFileSync(outside("sops-args"), "utf8")).toMatch(/--encrypt/);
});

test("plaintext secrets and the age identity never touch disk", () => {
  const { status, stdout, stderr } = run(["test:live:a"]);
  expect(status).toBe(0);
  const plaintext = readFileSync(outside("sops-stdin"), "utf8");
  expect(plaintext).toMatch(/canary: \S{16,}/);
  const value = /canary: (\S+)/.exec(plaintext)?.[1] ?? "";
  for (const file of [...files(ctx.repo), ...files(join(ctx.dir, "tmp"))]) {
    const text = readFileSync(file, "utf8");
    expect(text, file).not.toContain(value);
    expect(text, file).not.toContain(FAKE_IDENTITY);
  }
  expect(
    existsSync(outside("live-hits"))
      ? readFileSync(outside("live-hits"), "utf8")
      : "",
  ).toBe("");
  expect(stdout + stderr).not.toContain(value);
  expect(stdout).toContain(`::add-mask::${FAKE_IDENTITY}`);
  expect(
    (stdout + stderr).replace(`::add-mask::${FAKE_IDENTITY}`, ""),
  ).not.toContain(FAKE_IDENTITY);
  expect(readFileSync(outside("sops-args"), "utf8")).not.toContain(
    FAKE_IDENTITY,
  );
});

test("the identity reaches kore and sops only through the environment, and each run draws a fresh canary", () => {
  expect(run(["test:live:a"]).status).toBe(0);
  expect(facts()).toMatch(/^kore local up .* identity=yes /m);
  expect(readFileSync(outside("sops-identity"), "utf8")).toContain(
    "identity=yes",
  );
  const first = readFileSync(outside("sops-stdin"), "utf8");
  rmSync(outside("facts"));
  expect(run(["test:live:a"]).status).toBe(0);
  expect(readFileSync(outside("sops-stdin"), "utf8")).not.toBe(first);
});

test("the suites are pointed at the scratch environment", () => {
  expect(run(["test:live:a"]).status).toBe(0);
  expect(facts()).toMatch(/^suite test:live:a identity=yes env=nightly /m);
});

test("a secret the generator does not know fails before any cluster work and names the file", () => {
  writeFileSync(
    join(ctx.repo, "infra/environments/local/secrets/extra.enc.yaml"),
    "kind: Secret\n",
  );
  const { status, stderr, calls } = run(["test:live:a"]);
  expect(status).toBe(1);
  expect(stderr).toMatch(/extra\.enc\.yaml/);
  expect(stderr).toMatch(/generat/);
  expect(calls.some((call) => call.startsWith("kore local up"))).toBe(false);
});

test("the job summary records the duration and the peak memory", () => {
  writeFileSync(
    join(ctx.dir, "meminfo"),
    "MemTotal:       16384000 kB\nMemFree:         1000000 kB\nMemAvailable:   10384000 kB\n",
  );
  const summary = join(ctx.dir, "summary.md");
  const { status } = run(["test:live:a"], [], {
    GITHUB_STEP_SUMMARY: summary,
  });
  expect(status).toBe(0);
  const text = readFileSync(summary, "utf8");
  expect(text).toMatch(/duration: \d+s/i);
  expect(text).toMatch(/peak memory: 5859 MiB/i);
});

test("without /proc/meminfo the summary says memory was not measured", () => {
  const summary = join(ctx.dir, "summary.md");
  const { status } = run(["test:live:a"], [], {
    GITHUB_STEP_SUMMARY: summary,
    KORE_NIGHTLY_MEMINFO: join(ctx.dir, "absent"),
  });
  expect(status).toBe(0);
  expect(readFileSync(summary, "utf8")).toMatch(/peak memory: not measured/i);
});

test("an existing untracked scratch directory is refused, named and left alone", () => {
  const existing = join(ctx.repo, "infra/environments/nightly");
  mkdirSync(existing, { recursive: true });
  writeFileSync(join(existing, "mine.txt"), "keep");
  const { status, stderr, calls } = run(["test:live:a"]);
  expect(status).toBe(1);
  expect(stderr).toContain("infra/environments/nightly already exists");
  expect(readFileSync(join(existing, "mine.txt"), "utf8")).toBe("keep");
  expect(calls).toEqual([]);
});

const tree = (root: string) =>
  Object.fromEntries(files(root).map((f) => [f, readFileSync(f, "utf8")]));

const scratch = (path: string) =>
  readFileSync(outside(join("scratch-overlay", path)), "utf8");

function runWithScratchSnapshot() {
  fakes();
  const snapshot = join(ctx.dir, "snapshot-scratch-overlay.sh");
  writeFileSync(
    snapshot,
    `case "$*" in "kore local up"*) rm -rf "${outside("scratch-overlay")}"; cp -R "${ctx.repo}/infra/environments/nightly" "${outside("scratch-overlay")}" ;; esac
exec "${join(ctx.dir, "fake.sh")}" "$@"
`,
  );
  const kore = `bash ${snapshot} kore`;
  return run(["test:live:a"], [], { KORE_NIGHTLY_KORE: kore });
}

function refuseSetup(file: string, from: string, to: string, pattern: RegExp) {
  const path = join(ctx.repo, "infra/environments/local", file);
  writeFileSync(path, readFileSync(path, "utf8").replace(from, to));
  const { status, stderr, calls } = runWithScratchSnapshot();
  expect(status).toBe(1);
  expect(stderr).toMatch(pattern);
  expect(calls.some((call) => call.startsWith("kore local up"))).toBe(false);
  expect(calls.at(-1)).toBe(
    "kore local down --environment nightly --prune --purge-data",
  );
}

test("the scratch overlay gives istiod, ztunnel and gatekeeper a lower CPU request under the key each chart reads, and names their files in its environment", () => {
  runWithScratchSnapshot();
  expect(scratch("values/istiod.yaml")).toBe(
    "resources:\n  requests:\n    cpu: 100m\n",
  );
  expect(scratch("values/ztunnel.yaml")).toBe(
    "resources:\n  requests:\n    cpu: 50m\n",
  );
  expect(scratch("values/gatekeeper.yaml")).toBe(
    "controllerManager:\n  resources:\n    requests:\n      cpu: 25m\naudit:\n  resources:\n    requests:\n      cpu: 25m\n",
  );
  expect(scratch("environment.yaml")).toContain(
    '"istiod": ["infra/environments/nightly/values/istiod.yaml"], "ztunnel": ["infra/environments/nightly/values/ztunnel.yaml"], "gatekeeper": ["infra/environments/nightly/values/gatekeeper.yaml"]',
  );
});

test("the scratch overlay lowers the CPU request of prometheus, loki and tempo to 50m, and keeps their CPU limits", () => {
  runWithScratchSnapshot();
  expect(scratch("values/prometheus.yaml")).toContain('"cpu": "50m"');
  expect(scratch("values/prometheus.yaml")).toContain('"cpu": "500m"');
  for (const file of ["values/loki.yaml", "values/tempo.yaml"]) {
    expect(scratch(file)).toContain("requests: { cpu: 50m, memory: 256Mi }");
    expect(scratch(file)).toContain("limits: { cpu: 500m, memory: 1Gi }");
  }
});

test("the local overlay keeps every file it had, so the committed night config does not change", () => {
  const before = tree(join(ctx.repo, "infra/environments/local"));
  expect(runWithScratchSnapshot().status).toBe(0);
  expect(tree(join(ctx.repo, "infra/environments/local"))).toEqual(before);
});

test("a CPU request the scratch overlay cannot lower fails the night before any local up, naming the file, and cleanup still runs", () => {
  refuseSetup("values/loki.yaml", "cpu: 100m", "cpu: 200m", /loki\.yaml/);
});

test("a local environment with no istio-cni values fails the night before any local up, naming the file, and cleanup still runs", () => {
  refuseSetup(
    "environment.yaml",
    '"istio-cni": [',
    '"istio-cni-renamed": [',
    /add the istiod values to .*environment\.yaml/,
  );
});

const realRoot = fileURLToPath(new URL("../../../../", import.meta.url));

function rootWithScratchOverlay(): void {
  for (const dir of ["infra", "apps", "docs/decisions"]) {
    cpSync(join(realRoot, dir), join(ctx.repo, dir), {
      recursive: true,
      force: false,
      errorOnExist: false,
    });
  }
  cpSync(
    outside("scratch-overlay"),
    join(ctx.repo, "infra/environments/nightly"),
    { recursive: true },
  );
}

async function configCheck(): Promise<void> {
  const previous = process.env.KORE_ROOT;
  process.env.KORE_ROOT = ctx.repo;
  try {
    await loadRepository("nightly", ctx.repo);
  } finally {
    if (previous === undefined) {
      delete process.env.KORE_ROOT;
    } else {
      process.env.KORE_ROOT = previous;
    }
  }
}

test("the scratch overlay passes the config check of kore", async () => {
  expect(runWithScratchSnapshot().status).toBe(0);
  rootWithScratchOverlay();
  await configCheck();
});

test("the scratch overlay's image policy holds no appSigners, and the local overlay keeps it", () => {
  expect(runWithScratchSnapshot().status).toBe(0);
  expect(JSON.parse(scratch("values/image-policy.yaml"))).not.toHaveProperty(
    "appSigners",
  );
  expect(
    JSON.parse(
      readFileSync(
        join(ctx.repo, "infra/environments/local/values/image-policy.yaml"),
        "utf8",
      ),
    ),
  ).toHaveProperty("appSigners");
});

test("the config check still refuses appSigners in an overlay that is not local", async () => {
  expect(runWithScratchSnapshot().status).toBe(0);
  rootWithScratchOverlay();
  writeFileSync(
    join(ctx.repo, "infra/environments/nightly/values/image-policy.yaml"),
    readFileSync(
      join(ctx.repo, "infra/environments/local/values/image-policy.yaml"),
      "utf8",
    ),
  );
  await expect(configCheck()).rejects.toThrow(
    "appSigners: only the local environment reads it, so it is refused in nightly",
  );
});

test("a local image policy with no appSigners fails the night before any local up, naming the file, and cleanup still runs", () => {
  refuseSetup(
    "values/image-policy.yaml",
    '"appSigners":',
    '"appSignersRenamed":',
    /image-policy\.yaml/,
  );
});
