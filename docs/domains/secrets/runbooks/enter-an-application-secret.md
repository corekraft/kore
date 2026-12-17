# Enter an application secret

Use this runbook to put one application secret into the secrets folder and the sealed folder of an environment, as an agent. The value is encrypted to the public recipients of [`.sops.yaml`](../../../../.sops.yaml), and it is sealed offline with the public certificate of the Sealed Secrets controller of the environment. Nobody reads the value afterwards. Nobody needs a decrypt key or a cluster to enter it.

## Before you start

1. Check that the Service has a record under `infra/services`. Its `spec.organization` names the organization.
2. Choose the entry name. It has the form `<organization>/<service>/<key>`. The key must sit under the path of the Service. Do not use `..` or an empty part.
3. Choose the file name. It is lower-case letters, digits and hyphens, such as `api-key`.
4. Check that the environment has its controller certificate. It is `infra/environments/<environment>/sealed-secrets-cert.pem`. If the file is missing, a person exports it once, as the step below names. The command refuses to run without it.

## Enter the value

Pass the value on stdin. Never type it into a flag, a file or a terminal.

```sh
printf '%s' "$VALUE" | kore app-secret --environment nonprod --service <service> --entry <organization>/<service>/<key> --name <file name>
```

The command writes two files from the one value:

- `infra/environments/<environment>/secrets/<file name>.enc.yaml`, the SOPS file. It is the recovery source for a rebuild.
- `infra/environments/<environment>/sealed/external/<file name>.yaml`, a SealedSecret for the namespace `external`, with strict scope.

It prints four lines: the path of each file, then the SHA-256 digest of each file, in lower-case hex. The digests prove the files, not the value. The command prints no digest of the value, because a digest of a short value lets anyone confirm a guess.

The command refuses a value in argv, a `--value` flag, and a terminal on stdin. It refuses an entry outside the path of its Service. It refuses an empty value. It refuses a controller certificate that is missing, or that is past its `notAfter` date, and it writes nothing in either case.

## Export the controller certificate

This is a recorded step. A person does it once for each environment, and again after each key rotation of the controller. An agent does not do it, because an agent has no cluster access.

1. Read the certificate from the controller of the environment. Use the command `kubeseal --fetch-cert --controller-namespace sealed-secrets --controller-name sealed-secrets`, with the context of that environment.
2. Write the PEM to `infra/environments/<environment>/sealed-secrets-cert.pem`. Do not change it.
3. Commit the file in a pull request, and record the step on the ticket for the environment.

Old controller keys stay in the cluster after a key renewal, so older seals keep working. A key rotation makes new seals, and only a re-export puts the new certificate into git. After a key rotation, run the export again before the next seal, so the new seals use the current key.

## Then

1. Commit the two new files in a pull request. Do not edit either file by hand.
2. Do not read the value back or decrypt the file to check it. The digest of each file is the check that the file exists as written.
3. A digest posted on a ticket must be the digest of a ciphertext file, never of the value.
4. To rotate the value, run the command again with the same flags. The SealedSecret keeps the same name, so it replaces the old one on delivery.
</content>
