import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import test from "node:test";
import { loadRepository, type Repository } from "../config/index.js";
import { ProcessRunner, liveEnvironment } from "../runtime/index.js";
import {
  applyAndSettle,
  auditLineCount,
  auditSince,
  bao,
  composeNewSuborg,
  exists,
  readerAccounts,
  seedValue,
  type Scope,
} from "./suborg-openbao-cluster.live.js";
import {
  auditDeviceFound,
  auditHas,
  claimVerdict,
  kvMount,
  newSuborg,
  newSuborgAbsentGaps,
  openbaoAnswer,
  preflightGaps,
  readOperatorToken,
  roleAnswer,
  suborgAuthRole,
  suborgNamespace,
  suborgSecretPath,
  suborgStore,
  tokenLookupCommand,
  tokenLookupGap,
  type Check,
  type ClaimId,
  type OpenbaoFacts,
  type Verdict,
} from "./suborg-openbao-proof.live.js";
import { cleanup, configSnapshot } from "./suborg-openbao-state.live.js";
import { kubernetesAuthFound } from "./suborg-openbao-snapshot.live.js";

const live = {
  concurrency: false,
  skip:
    process.env.KORE_RUN_LIVE !== "1"
      ? "set KORE_RUN_LIVE=1 to opt into the suborg OpenBao proof (#1594)"
      : false,
  timeout: 45 * 60 * 1000,
};

type Results = Partial<Record<ClaimId, Check[]>>;

async function readStdin(): Promise<string> {
  if (process.stdin.isTTY) {
    return "";
  }
  process.stdin.setEncoding("utf8");
  let text = "";
  for await (const chunk of process.stdin) {
    text += chunk;
  }
  return text;
}

async function openbaoFacts(scope: Scope): Promise<OpenbaoFacts> {
  const roleCommand = `bao read -format=json auth/kubernetes/role/${suborgAuthRole}`;
  const mountsCommand = "bao secrets list -format=json";
  const auditsCommand = "bao audit list -format=json";
  const methodsCommand = "bao auth list -format=json";
  const role = roleAnswer(await bao(scope, roleCommand), roleCommand);
  const mounts = openbaoAnswer(await bao(scope, mountsCommand), mountsCommand);
  const audits = openbaoAnswer(await bao(scope, auditsCommand), auditsCommand);
  const methods = openbaoAnswer(
    await bao(scope, methodsCommand),
    methodsCommand,
  );
  return {
    roleFound: role !== undefined,
    kvMountFound: mounts.includes(`"${kvMount}/"`),
    auditDeviceFound: auditDeviceFound(audits),
    kubernetesAuthFound: kubernetesAuthFound(methods),
  };
}

async function preflight(
  scope: Scope,
  repository: Repository,
  token: string,
): Promise<void> {
  const tokenLookup = await bao(scope, tokenLookupCommand);
  const gaps = preflightGaps({
    tokenPresent: token !== "",
    newSuborgRecord: existsSync(
      join(
        repository.root,
        "infra/environments",
        repository.environment.name,
        "organizations",
        `${newSuborg}.json`,
      ),
    ),
    readerAccounts: await readerAccounts(scope),
    tokenLookup,
    openbao:
      token !== "" && tokenLookupGap(tokenLookup) === undefined
        ? await openbaoFacts(scope)
        : undefined,
  });
  assert.deepEqual(
    gaps,
    [],
    `the suborg OpenBao proof cannot start:\n${gaps.join("\n")}`,
  );
}

async function proveOwnRefusedAudited(scope: Scope): Promise<Results> {
  const own = await seedValue(scope, "proof-one");
  await seedValue(scope, "proof-two");
  const auditedFrom = await auditLineCount(scope);
  const read = await applyAndSettle(
    scope,
    "proof-one",
    "proof-own",
    suborgSecretPath("proof-one"),
    "True",
  );
  const refused = await applyAndSettle(
    scope,
    "proof-one",
    "proof-refused",
    suborgSecretPath("proof-two"),
    "False",
  );
  const audit = await auditSince(scope, auditedFrom);
  return {
    own: [{ name: "proof-one reads its own value", holds: read.value === own }],
    refused: [
      {
        name: "proof-one's ExternalSecret for proof-two's path is not Ready",
        holds: refused.status === "False",
      },
      {
        name: "no secret was materialised from proof-two's path",
        holds: refused.value === undefined,
      },
    ],
    audited: [
      {
        name: "the audit device records proof-one's read as allowed",
        holds: auditHas(audit, {
          path: `${kvMount}/data/${suborgSecretPath("proof-one")}`,
          denied: false,
          operation: "read",
        }),
      },
      {
        name: "the audit device records proof-one's read of proof-two's path as denied",
        holds: auditHas(audit, {
          path: `${kvMount}/data/${suborgSecretPath("proof-two")}`,
          denied: true,
          operation: "read",
        }),
      },
    ],
  };
}

async function proveNewSuborg(
  scope: Scope,
  environment: string,
): Promise<Check[]> {
  const absent = newSuborgAbsentGaps({
    namespaceFound: await exists(
      scope,
      "namespace",
      suborgNamespace(newSuborg),
    ),
    storeFound: await exists(
      scope,
      "clustersecretstore",
      suborgStore(newSuborg),
    ),
  });
  assert.deepEqual(absent, [], `the claim cannot start:\n${absent.join("\n")}`);
  const before = await configSnapshot(scope);
  await composeNewSuborg(scope, environment);
  const after = await configSnapshot(scope);
  const value = await seedValue(scope, newSuborg);
  const read = await applyAndSettle(
    scope,
    newSuborg,
    "proof-new",
    suborgSecretPath(newSuborg),
    "True",
  );
  return [
    {
      name: "the OpenBao configuration is unchanged by proof-three's composition",
      holds: before === after,
    },
    { name: "proof-three reads its own value", holds: read.value === value },
  ];
}

function verdictsOf(results: Results): Record<ClaimId, Verdict> {
  return {
    own: claimVerdict(results.own),
    refused: claimVerdict(results.refused),
    audited: claimVerdict(results.audited),
    newSuborg: claimVerdict(results.newSuborg),
  };
}

test(
  "a suborg reads its own path, is refused another's, is audited, and a new suborg needs no OpenBao change (#1594)",
  live,
  async () => {
    const token = readOperatorToken(await readStdin());
    const repository = await loadRepository(liveEnvironment());

    const checkout = resolve(process.cwd(), "../..");
    assert.notEqual(
      resolve(repository.root),
      checkout,
      `KORE_ROOT names this checkout (${checkout}): the proof runs on the throwaway copy, never on the checkout`,
    );
    const scope: Scope = {
      runner: new ProcessRunner(),
      base: ["--context", repository.environment.kubeContext],
      token,
    };
    const results: Results = {};
    let leftovers: string[] = [];
    try {
      await preflight(scope, repository, token);
      Object.assign(results, await proveOwnRefusedAudited(scope));
      results.newSuborg = await proveNewSuborg(
        scope,
        repository.environment.name,
      );
    } finally {
      leftovers = await cleanup(scope);
      if (leftovers.length > 0) {
        console.error(
          `the proof's cleanup left these behind, so check them by hand now:\n${leftovers.join("\n")}`,
        );
      }
    }
    const verdicts = verdictsOf(results);
    console.log(JSON.stringify({ claims: results, verdicts }, null, 2));
    assert.deepEqual(
      leftovers,
      [],
      `the proof's objects were not all removed, or the token was not revoked:\n${leftovers.join("\n")}`,
    );
    assert.deepEqual(
      Object.entries(verdicts)
        .filter(([, verdict]) => verdict !== "pass")
        .map(([claim]) => claim),
      [],
      "a claim did not pass; the printed checks name the one that did not hold",
    );
  },
);
