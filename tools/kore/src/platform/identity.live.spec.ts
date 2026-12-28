import assert from "node:assert/strict";
import test from "node:test";
import { evaluateAudit, type Repository } from "../config/index.js";
import { liveEnvironment, type Runner } from "../runtime/index.js";
import { deployedImage } from "./admission-probe.js";
import { excludedServiceValues } from "./golden-path-delivery-excluded-services.js";
import {
  constraints,
  live,
  namespace,
  read,
  setup,
  viaGateway,
} from "./identity-live.js";
import {
  admissionCheckOf,
  declaredApplicationNamespaces,
  imageInventoryReading,
  notCheckedYet,
  readApplications,
  readServiceRecords,
} from "./identity-namespaces-support.js";
import { workloadVerdict } from "./workload-probe.js";

test(
  "every enforcing Gatekeeper constraint audits clean, and every dryrun constraint records its violations as promotion evidence",
  live,
  async () => {
    const { repository, runner } = await setup();
    const evidence: Record<string, unknown> = {};
    const failures: string[] = [];
    for (const { kind, name } of await constraints(repository)) {
      const report = evaluateAudit(
        JSON.parse(
          await read(
            repository,
            runner,
            "get",
            `${kind.toLowerCase()}.constraints.gatekeeper.sh`,
            name,
            "--output=json",
          ),
        ) as Record<string, unknown>,
      );
      if (report.failure) {
        failures.push(report.failure);
      }
      evidence[name] = {
        action: report.action,
        ...report.evidence,
        sample: report.sample,
      };
    }
    console.log(
      JSON.stringify({ environment: liveEnvironment(), evidence }, null, 2),
    );
    assert.deepEqual(failures, []);
  },
);

test(
  "a workload using the default ServiceAccount is rejected once its constraint enforces",
  live,
  async (t) => {
    const { repository, runner } = await setup();
    const action = (
      await read(
        repository,
        runner,
        "get",
        "koreworkloadidentity.constraints.gatekeeper.sh",
        "kore-workload-identity",
        "--output=jsonpath={.spec.enforcementAction}",
      )
    ).trim();
    if (action !== "deny") {
      t.skip(
        `kore-workload-identity is ${action}; it rejects only after promotion`,
      );
      return;
    }
    const image = await deployedImage(repository, runner, namespace);
    const verdict = await workloadVerdict(
      repository,
      runner,
      namespace,
      image,
      "default",
    );
    assert.equal(
      verdict.admitted,
      false,
      "the default ServiceAccount must be rejected",
    );
    assert.match(verdict.detail, /default ServiceAccount is forbidden/);
  },
);

test(
  "ztunnel authenticates the reference workloads with the documented SPIFFE principals",
  live,
  async () => {
    const { repository, runner } = await setup();
    await viaGateway(repository, runner, "/api");
    const logs = await read(
      repository,
      runner,
      "--namespace",
      "istio-system",
      "logs",
      "daemonset/ztunnel",
      "--since=5m",
      "--all-containers",
    );
    const principal = new RegExp(
      `spiffe://cluster\\.local/ns/${namespace}/sa/reference-(frontend|api|api-waypoint)`,
    );
    assert.match(
      logs,
      principal,
      "ztunnel access logs must show a SPIFFE identity of the form spiffe://<trust-domain>/ns/<namespace>/sa/<account>",
    );
  },
);

async function declarationsOf(repository: Repository, runner: Runner) {
  const { excludedServices = [] } = await excludedServiceValues(
    repository,
    runner,
    "HEAD",
  );
  return declaredApplicationNamespaces(
    repository,
    await readApplications(repository.root),
    {
      reference: {
        namespace,
        source: "the reference app's namespace in identity-live.ts",
      },
    },
    await readServiceRecords(repository.root, repository.environment.name),
    excludedServices,
  );
}

function nextStep(
  environment: string,
  { application, source }: { application: string; source: string },
  action: string,
): string {
  if (application === "reference") {
    return `Run \`kore app up reference --environment ${environment}\` to ${action}.`;
  }
  if (source.startsWith("component ")) {
    return `Run \`kore platform up --environment ${environment}\` to ${action}.`;
  }
  return `Correct what creates this namespace: ${source}. Then run \`kore platform up --environment ${environment}\` to ${action}.`;
}

test(
  "every application under apps/ that the environment declares is enrolled in image admission and the ambient mesh",
  live,
  async () => {
    const { repository, runner } = await setup();
    const { declared, undeclared, leftOut, failures } = await declarationsOf(
      repository,
      runner,
    );
    console.log(imageInventoryReading(repository.environment));
    for (const { name, reason } of leftOut) {
      console.log(
        `note: ${name} is left out of the golden path, because ${reason}`,
      );
    }
    for (const application of undeclared) {
      console.log(
        `note: apps/${application} declares no namespace in this environment, so no namespace of it is checked`,
      );
    }
    console.log(
      `note: ${notCheckedYet.title}: ${notCheckedYet.records.join(", ")}. Tracked by ${notCheckedYet.links.join(" and ")}`,
    );
    for (const declaration of declared) {
      const { application, namespace: target, source } = declaration;
      console.log(
        `checking namespace ${target} of ${application}, declared by ${source}`,
      );
      let labels: Record<string, string>;
      try {
        const raw = await read(
          repository,
          runner,
          "get",
          "namespace",
          target,
          "--output=jsonpath={.metadata.labels}",
        );
        labels =
          raw.trim() === "" ? {} : (JSON.parse(raw) as Record<string, string>);
      } catch (error) {
        const detail = error instanceof Error ? error.message : String(error);
        failures.push(
          /Error from server \(NotFound\)/.test(detail)
            ? `${target} does not exist in the cluster, though ${source} declares it. ${nextStep(repository.environment.name, { application, source }, "create it")}`
            : `${target} cannot be read from the cluster, though ${source} declares it: ${detail}. Check the kube context of the environment in its environment.yaml, then run this test again.`,
        );
        continue;
      }
      const admission = admissionCheckOf(declaration, repository.environment);
      if (!admission.required) {
        console.log(`note: ${admission.note}`);
      } else if (labels["policy.sigstore.dev/include"] !== "true") {
        failures.push(
          `${target} is not enrolled in image admission, though ${source} declares it. ${nextStep(repository.environment.name, { application, source }, "enrol it in image admission")}`,
        );
      }
      if (labels["istio.io/dataplane-mode"] !== "ambient") {
        failures.push(
          `${target} is not in the ambient mesh, though ${source} declares it. ${nextStep(repository.environment.name, { application, source }, "put it in the ambient mesh")}`,
        );
      }
    }
    assert.ok(failures.length === 0, failures.join("\n"));
  },
);
