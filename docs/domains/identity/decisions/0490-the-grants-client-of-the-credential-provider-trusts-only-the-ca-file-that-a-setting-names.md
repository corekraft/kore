---
status: superseded
superseded-by: docs/domains/identity/decisions/0504-the-grants-client-and-the-token-exchange-of-the-credential-provider-trust-only-the-ca-file-that-each-setting-names.md
summary: The Grants client of the credential provider trusts only the CA file that the setting KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE names, keeps the JDK host check for Grants, and behaves as on main when the setting is not set; the flag credential-provider is off in every environment.
date: 2026-12-31
last-verified: 2026-12-31
---

# ADR 0490: The Grants client of the credential provider trusts only the CA file that the setting names

Source: [proof(identity): the credential provider gives one actor its credential on the Substrate trial cluster and refuses the others](https://github.com/corekraft/kore/issues/8395)

## Context

The credential provider calls Grants for the worker identity of a sandbox. The app is [The credential provider lives in its own small Kotlin app that Identity owns](0336-the-credential-provider-lives-in-its-own-small-kotlin-app-that-identity-owns.md). The provider calls Grants at the address in the setting `KORE_CREDENTIAL_PROVIDER_GRANTS_URL` and sends the bearer token from the file in the setting `KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_FILE`.

On the Substrate trial cluster, the system roots do not hold the CA that signs the certificate of Grants. The client needs the CA in a file. The change in [feat(credential-provider): the Grants client trusts the CA of a file the setting names](https://github.com/corekraft/kore/pull/9888) adds the setting and the trust check.

The chart of the credential provider renders only with the flag `credential-provider` on. [The credential provider chart renders only with its flag on, and sets the pod, token and trust settings described here](0483-the-credential-provider-chart-renders-only-with-its-flag-on-and-fixes-its-pod-token-and-trust-settings.md) gives the chart rules. The flag `credential-provider` is off in every environment.

## Decision

1. The Grants client reads the path of a CA file from the setting `KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE`.
2. When the setting is not blank, the Grants client trusts only the CA certificates in that file. It does not use the system roots for Grants.
3. The trust check uses the host check of the JDK. The client refuses a Grants certificate that does not name the host of the address in `KORE_CREDENTIAL_PROVIDER_GRANTS_URL`.
4. The provider does not start when it cannot read the CA file as a PEM file. The client trusts each certificate in the file as a trust anchor. A file with no certificate stops the provider. The failure message names the setting and the path.
5. When the setting names a file, the client uses it. If the TLS connection to Grants fails, the failure message names the class of the TLS failure. The fix names the setting.
6. When the setting is not set or is blank, the Grants client behaves as on main. It keeps the same trust and the same failure messages.
7. The flag `credential-provider` is off in every environment.

## Reasons

- The system roots do not hold the private CA of Grants on the Substrate trial cluster, so the client needs the CA from a file.
- The client trusts only the CA file and no system root. If it also accepted the system roots, any public CA could sign a certificate for the host of Grants and pass the check.
- The host check stays on. The setting changes the trust anchors, not the check of the host name.
- A CA file that the provider cannot read stops the provider at start. The operator sees the cause before a fetch fails.
- Without the setting, the Grants client keeps the behavior of main. The flag is off in every environment, so this change is dark and changes no running provider.
- The failure message names the TLS failure class, and the fix names the setting. An operator can find the CA file to fix from the message.

## Consequences

- No chart sets `KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE` yet, and no chart has a value or a mount for it. A chart that sets it also adds the value and the mount. The file must hold a readable PEM file of the CA that signs the certificate of Grants.
- When the setting names a CA file, the Grants client refuses a certificate that another CA signs. It also refuses a certificate past its end time and a certificate for another host name.
- With the setting not set or blank, the Grants client keeps the trust and the messages of main.
- A change to the trust rule needs a new record that replaces this one.
