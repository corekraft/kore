---
status: accepted
summary: The Grants client trusts only the CA file of KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE, the token exchange trusts only the CA file of KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_CA_FILE, a blank setting means the system roots for the token exchange, the host check stays on for both, the default ServiceAccount token is refused, and the flag credential-provider is off in every environment.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0507: The Grants client and the token exchange of the credential provider trust only the CA file that each setting names

Source: [proof(identity): the credential provider gives one actor its credential on the Substrate trial cluster and refuses the others](https://github.com/corekraft/kore/issues/8395)

## Context

The credential provider calls Grants for the worker identity of a sandbox. The app is [The credential provider lives in its own small Kotlin app that Identity owns](0336-the-credential-provider-lives-in-its-own-small-kotlin-app-that-identity-owns.md). The provider calls two addresses over TLS:

- Grants, at the address in `KORE_CREDENTIAL_PROVIDER_GRANTS_URL`. The provider sends the bearer token from the file in `KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_FILE`, or an access token from the token exchange.
- The token endpoint of the realm, at the address in `KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_ENDPOINT`. The provider sends a client assertion there, built from the projected ServiceAccount token in `KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE`.

[The Grants client of the credential provider trusts only the CA file that a setting names](0490-the-grants-client-of-the-credential-provider-trusts-only-the-ca-file-that-a-setting-names.md) gave one CA file to both addresses. That made one CA anchor the token endpoint too. This record replaces that record.

The chart of the credential provider renders only with the flag `credential-provider` on. [The credential provider chart renders only with its flag on, and sets the pod, token and trust settings described here](0483-the-credential-provider-chart-renders-only-with-its-flag-on-and-fixes-its-pod-token-and-trust-settings.md) gives the chart rules. The flag `credential-provider` is off in every environment.

## Decision

1. The Grants client reads the path of its CA file from `KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE`. When the setting names a file, the Grants client trusts only the certificates in that file. It does not use the system roots for Grants.
2. The token exchange reads the path of its CA file from `KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_CA_FILE`. When the setting names a file, the token exchange trusts only the certificates in that file. It does not use the system roots for the token endpoint.
3. When `KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_CA_FILE` is not set or is blank, the token exchange uses the system roots.
4. The CA file of Grants does not anchor the token endpoint. The CA file of the token endpoint does not anchor Grants.
5. Both clients keep the host check of the JDK. Each client refuses a certificate that does not name the host of its own address.
6. The provider trusts each certificate in a CA file as a trust anchor. A CA file may hold more than one certificate. A file with no certificate stops the provider at start, and the failure message names the setting and the path.
7. For both addresses, the provider names a TLS failure as a TLS failure with its class. The failure is not retryable. The provider does not read a TLS failure as an unreachable address, also when the setting is not set.
8. A 400 answer from the token endpoint names a refused client assertion or request. Its fix names `KORE_CREDENTIAL_PROVIDER_GRANTS_CLIENT_ID` and `KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE`, not the token endpoint setting.
9. The setting `KORE_CREDENTIAL_PROVIDER_GRANTS_SERVICE_ACCOUNT_TOKEN_FILE` refuses the default Kubernetes ServiceAccount token directories. The refusal resolves `..` and symbolic links first. The OpenBao token file setting uses the same rule. The provider does not start when a setting refuses its path.
10. The provider discards an access token that an invalidation overtakes during its exchange. The provider does not cache it and does not give it out.
11. When a CA file becomes unreadable after start, the provider writes one line that names the setting and the cause. This holds for both CA files.
12. When a setting is not set or is blank, the behavior stays as on main, with two exceptions. Rule 7 applies. A blank token CA setting makes the token endpoint use the system roots. This holds also when the operator sets the Grants CA setting. Main trusted the Grants CA file for the token endpoint. No chart sets these settings yet.
13. The flag `credential-provider` is off in every environment.

## Reasons

- The system roots do not hold the private CA of Grants on the Substrate trial cluster. So the Grants client needs its CA from a file.
- The realm token endpoint has its own certificate. One CA setting for both addresses let one CA pass both, so each address needs its own setting.
- Two separate trust sets keep each address's trust narrow. A CA that signs one address cannot pass the other.
- The host check stays on. The settings change the trust anchors, not the check of the host name.
- A TLS failure is a trust problem, not a network problem. Retrying it hides the cause, so the provider names the class and stops.
- The default ServiceAccount token also works against the Kubernetes API. The provider must not post it to the token endpoint or send it to OpenBao.
- The token exchange must not give out a rejected token. An invalidation that overtakes an exchange makes the fetched token suspect, so the provider discards it.

## Consequences

- Before the flag `credential-provider` goes on where Grants uses a private CA, the operator sets `KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE`. The file holds one or more PEM certificates of the CA that signs the certificate of Grants.
- Before the flag goes on where the realm token endpoint uses a private CA, the operator sets `KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_CA_FILE`. The file holds one or more PEM certificates of the CA that signs the certificate of the realm token endpoint.
- No chart sets `KORE_CREDENTIAL_PROVIDER_GRANTS_CA_FILE` or `KORE_CREDENTIAL_PROVIDER_GRANTS_TOKEN_CA_FILE` yet. A chart that sets either setting also adds its value and its mount.
- A CA file that the provider cannot read after start makes the next connection fail. The provider writes one line that names the setting and the cause.
- A change to the trust rule of either address needs a new record that replaces this one.
