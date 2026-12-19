import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROLE = resolve(HERE, "../../../infra/hosts/vps/roles/agents");
const KORE_READER = resolve(
  HERE,
  "../../kore/src/security/ledger-copy-credential.ts",
);
const SERVICE = "templates/kore-ledger-copy.service.j2";
const CREDENTIAL = "ledger-copy-write";
const CREDSTORE_FILE = `/etc/credstore.encrypted/${CREDENTIAL}`;

const read = (path: string): string => readFileSync(join(ROLE, path), "utf8");

function credentialBlocks(tasks: string): string[] {
  return tasks
    .split("\n- name: ")
    .filter((block) => /write credential/.test(block.split("\n")[0] ?? ""));
}

describe("the stage ledger copy loads its write credential from a systemd encrypted credential", () => {
  it("loads the credential by its name with no path, only while ledger-offsite-copy is on", () => {
    expect(read(SERVICE)).toMatch(
      new RegExp(
        `^\\{% if agents_ledger_offsite_copy_enabled %\\}\\nLoadCredentialEncrypted=${CREDENTIAL}\\n\\{% endif %\\}$`,
        "m",
      ),
    );
  });

  it("names the same credential that the kore reader looks for in CREDENTIALS_DIRECTORY", () => {
    expect(readFileSync(KORE_READER, "utf8")).toMatch(
      new RegExp(
        `^export const LEDGER_COPY_CREDENTIAL = "${CREDENTIAL}";$`,
        "m",
      ),
    );
  });

  it("reads the flag ledger-offsite-copy from the local overlay, off when that overlay does not set it", () => {
    expect(read("defaults/main.yaml")).toMatch(
      /^agents_ledger_offsite_copy_enabled: "\{\{ agents_loop_host and agents_local_environment\.features\['ledger-offsite-copy'\] \| default\(false\) \}\}"$/m,
    );
  });

  it("looks for the credential file only while the flag is on, in the folder where systemd finds a path-less credential", () => {
    const blocks = credentialBlocks(read("tasks/main.yaml"));

    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatch(
      /^ {2}when: agents_ledger_offsite_copy_enabled$/m,
    );
    expect(blocks[1]).toMatch(
      /^ {2}when: agents_ledger_offsite_copy_enabled and not agents_ledger_copy_credential\.stat\.exists$/m,
    );
    expect(blocks[0]).toMatch(
      new RegExp(
        `ansible\\.builtin\\.stat:\\n {4}path: ${CREDSTORE_FILE}\\n {4}get_checksum: false\\n {2}register: agents_ledger_copy_credential`,
      ),
    );
  });

  it("stops the Ansible run, naming the fix and printing no value, while the flag is on and the file is absent", () => {
    const blocks = credentialBlocks(read("tasks/main.yaml"));

    for (const block of blocks) {
      expect(block).not.toMatch(
        /slurp|ansible\.builtin\.(shell|command|copy|fetch)|\.content/,
      );
    }
    expect(blocks[1]).toMatch(
      /ansible\.builtin\.fail:\n {4}msg: "The stage ledger copy write credential is absent from \/etc\/credstore\.encrypted; create it as docs\/operations\/ledger-offsite-copy\.md describes, then rerun the Ansible run\."\n {2}when: agents_ledger_offsite_copy_enabled and not agents_ledger_copy_credential\.stat\.exists/,
    );
  });
});
