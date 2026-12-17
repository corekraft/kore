# Enter an application secret

Use this runbook to put one application secret into the secrets folder of an environment, as an agent. The value is encrypted to the public recipients of [`.sops.yaml`](../../../../.sops.yaml). Nobody reads the value afterwards. Nobody needs a decrypt key to enter it.

## Before you start

1. Check that the Service has a record under `infra/services`. Its `spec.organization` names the organization.
2. Choose the entry name. It has the form `<organization>/<service>/<key>`. The key must sit under the path of the Service. Do not use `..` or an empty part.
3. Choose the file name. It is lower-case letters, digits and hyphens, such as `api-key`.

## Enter the value

Pass the value on stdin. Never type it into a flag, a file or a terminal.

```sh
printf '%s' "$VALUE" | kore app-secret --environment nonprod --service <service> --entry <organization>/<service>/<key> --name <file name>
```

The command writes `infra/environments/<environment>/secrets/<file name>.enc.yaml`. It prints one line: the SHA-256 digest of the value, in lower-case hex. The digest matches the value. It does not show the value.

The command refuses a value in argv, a `--value` flag, and a terminal on stdin. It refuses an entry outside the path of its Service. It refuses an empty value.

## Then

1. Commit the new file in a pull request. Do not edit the file by hand.
2. Do not read the value back, and do not decrypt the file to check it. The digest is the check.
3. To rotate the value, run the command again with the same flags. It replaces the file.

The delivery of the file into the cluster is a separate change. This runbook does not cover it.
