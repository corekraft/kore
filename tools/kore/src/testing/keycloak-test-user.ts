import type { Repository } from "../config/index.js";
import { gatewayEntryPort, keycloakHostname } from "../config/index.js";
import type { Runner } from "../runtime/index.js";
import { assertLocalProfile } from "./local-profile.js";

const namespace = "keycloak";
const adminSecretName = "keycloak-admin";
export const defaultRealm = "platform";
const operatorsGroupPath = "platform/platform-operators";

interface Reply {
  status: number;
  location?: string | undefined;
  body: string;
}

const line = (key: string, value: string): string =>
  `${key} = ${JSON.stringify(value)}`;

function curlArguments(host: string): string[] {
  return [
    "--silent",
    "--show-error",
    "--insecure",
    "--resolve",
    `${host}:${gatewayEntryPort}:127.0.0.1`,
    "--config",
    "-",
  ];
}

function expectStatus(reply: Reply, expected: number, what: string): void {
  if (reply.status !== expected) {
    throw new Error(`Keycloak refused to ${what}: HTTP ${reply.status}`);
  }
}

async function adminToken(
  repository: Repository,
  runner: Runner,
  host: string,
): Promise<string> {
  const { stdout } = await runner.run(
    "kubectl",
    [
      "--context",
      repository.environment.kubeContext,
      "--namespace",
      namespace,
      "get",
      "secret",
      adminSecretName,
      "--output=json",
    ],
    { capture: true },
  );
  const data = (JSON.parse(stdout) as { data?: Record<string, string> }).data;
  if (data?.["username"] === undefined || data["password"] === undefined) {
    throw new Error(
      `the ${adminSecretName} Secret in ${namespace} has no admin credentials; run kore platform up so Keycloak is installed first`,
    );
  }
  const username = Buffer.from(data["username"], "base64").toString("utf8");
  const password = Buffer.from(data["password"], "base64").toString("utf8");
  const { stdout: tokenBody } = await runner.run("curl", curlArguments(host), {
    capture: true,
    input: [
      line(
        "url",
        `https://${host}/realms/master/protocol/openid-connect/token`,
      ),
      line("data-urlencode", "grant_type=password"),
      line("data-urlencode", "client_id=admin-cli"),
      line("data-urlencode", `username=${username}`),
      line("data-urlencode", `password=${password}`),
    ].join("\n"),
  });
  const token = (JSON.parse(tokenBody) as { access_token?: unknown })
    .access_token;
  if (typeof token !== "string") {
    throw new Error(
      "Keycloak issued no admin token; check that the keycloak-admin Secret matches the running Keycloak",
    );
  }
  return token;
}

export class KeycloakTestUsers {
  private constructor(
    private readonly runner: Runner,
    private readonly host: string,
    private token: string,
    private readonly renew: () => Promise<string>,
    private readonly realm: string,
  ) {}

  static async connect(
    repository: Repository,
    runner: Runner,
    realm: string = defaultRealm,
  ): Promise<KeycloakTestUsers> {
    await assertLocalProfile(repository, runner);
    const host = keycloakHostname(repository.environment);
    const renew = () => adminToken(repository, runner, host);
    return new KeycloakTestUsers(runner, host, await renew(), renew, realm);
  }

  async create(username: string, password: string): Promise<string> {
    const reply = await this.send("POST", `/admin/realms/${this.realm}/users`, {
      username,
      enabled: true,
      firstName: "Sign-in",
      lastName: "Check",
      email: `${username}@example.invalid`,
      emailVerified: true,
      requiredActions: [],
      credentials: [{ type: "password", value: password, temporary: false }],
    });
    expectStatus(reply, 201, `create the test user ${username}`);
    const id = reply.location?.split("/").at(-1);
    if (id === undefined || id === "") {
      throw new Error(
        `Keycloak created ${username} but its Location header named no id`,
      );
    }
    return id;
  }

  async addToOperators(userId: string): Promise<void> {
    const group = await this.send(
      "GET",
      `/admin/realms/${this.realm}/group-by-path/${operatorsGroupPath}`,
    );
    expectStatus(group, 200, "find the platform-operators group");
    const groupId = (JSON.parse(group.body) as { id?: string }).id;
    if (groupId === undefined) {
      throw new Error("Keycloak named no id for the platform-operators group");
    }
    const put = await this.send(
      "PUT",
      `/admin/realms/${this.realm}/users/${userId}/groups/${groupId}`,
    );
    expectStatus(put, 204, `add user ${userId} to platform-operators`);
  }

  async remove(userId: string): Promise<void> {
    const path = `/admin/realms/${this.realm}/users/${userId}`;
    let reply = await this.send("DELETE", path);
    if (reply.status === 401) {
      this.token = await this.renew();
      reply = await this.send("DELETE", path);
    }
    if (reply.status === 404) {
      return;
    }
    expectStatus(reply, 204, `remove the test user ${userId}`);
  }

  async findIdByUsername(username: string): Promise<string | undefined> {
    const reply = await this.send(
      "GET",
      `/admin/realms/${this.realm}/users?username=${encodeURIComponent(username)}&exact=true`,
    );
    if (reply.status !== 200) {
      throw new Error(
        `Keycloak refused to look up the test user ${username}: HTTP ${reply.status}. Check that Keycloak runs with kore platform up and that the keycloak-admin Secret matches it, then run the same command again.`,
      );
    }
    const users = JSON.parse(reply.body) as { id: string; username: string }[];
    return users.find((user) => user.username === username)?.id;
  }

  private async send(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<Reply> {
    const config = [
      line("url", `https://${this.host}${path}`),
      "include",
      line("header", `Authorization: Bearer ${this.token}`),
      line("header", "Content-Type: application/json"),
    ];
    if (method !== "GET") {
      config.push(line("request", method));
    }
    if (body !== undefined) {
      config.push(line("data-binary", JSON.stringify(body)));
    }
    const { stdout } = await this.runner.run("curl", curlArguments(this.host), {
      capture: true,
      input: config.join("\n"),
    });
    const [head = "", ...rest] = stdout.split(/\r?\n\r?\n/);
    const statuses = [...head.matchAll(/^HTTP\/\S+\s+(\d{3})/gm)];
    return {
      status: Number(statuses.at(-1)?.[1] ?? 0),
      location: /^location:\s*(\S+)/im.exec(head)?.[1],
      body: rest.join("\n\n"),
    };
  }
}
