export type Kubectl = (args: string[]) => Promise<string>;

const CLAIM = "postgresqlinstances.platform.kore.dev";
const CLUSTER = "clusters.postgresql.cnpg.io";

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function field(
  subject: string,
  label: string,
  kubectl: Kubectl,
  args: string[],
): Promise<string> {
  try {
    const value = (await kubectl(args)).trim();
    return `${subject}: ${label} ${value === "" ? "none reported" : value}`;
  } catch (error) {
    return `${subject}: ${label} could not be read: ${reasonOf(error)}`;
  }
}

async function block(
  subject: string,
  kubectl: Kubectl,
  args: string[],
): Promise<string[]> {
  try {
    const value = (await kubectl(args)).trim();
    return [
      `${subject}:`,
      ...(value === "" ? ["none reported"] : value.split("\n")),
    ];
  } catch (error) {
    return [`${subject}: could not be read: ${reasonOf(error)}`];
  }
}

export async function timeoutDiagnostics(
  name: string,
  namespace: string,
  kubectl: Kubectl,
): Promise<string[]> {
  const scope = `--namespace=${namespace}`;
  const claim = `claim ${name}`;
  const cluster = `database cluster ${name}`;
  const claimRef = `${CLAIM}/${name}`;
  const clusterRef = `${CLUSTER}/${name}`;
  return [
    await field(claim, "phase", kubectl, [
      scope,
      "get",
      claimRef,
      "--output=jsonpath={.status.phase}",
    ]),
    await field(claim, "conditions", kubectl, [
      scope,
      "get",
      claimRef,
      "--output=jsonpath={.status.conditions}",
    ]),
    await field(cluster, "phase", kubectl, [
      scope,
      "get",
      clusterRef,
      "--output=jsonpath={.status.phase}",
    ]),
    await field(cluster, "conditions", kubectl, [
      scope,
      "get",
      clusterRef,
      "--output=jsonpath={.status.conditions}",
    ]),
    ...(await block(`events of namespace ${namespace}`, kubectl, [
      scope,
      "get",
      "events",
      "--sort-by=.lastTimestamp",
    ])),
    ...(await block(`volume claim of ${name}`, kubectl, [
      scope,
      "get",
      "pvc",
      `--selector=cnpg.io/cluster=${name}`,
      '--output=jsonpath={range .items[*]}{.metadata.name} {.status.phase} {.status.conditions}{"\\n"}{end}',
    ])),
  ];
}
