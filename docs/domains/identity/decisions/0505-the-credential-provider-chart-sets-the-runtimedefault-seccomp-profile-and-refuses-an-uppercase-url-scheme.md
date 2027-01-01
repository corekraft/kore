---
status: accepted
summary: The credential provider chart sets the RuntimeDefault seccomp profile on the pod and the provider container, and refuses an OpenBao address whose URL scheme is not lowercase.
date: 2027-01-01
last-verified: 2027-01-01
---

# ADR 0505: The credential provider chart sets the RuntimeDefault seccomp profile on the pod and the container, and refuses an uppercase URL scheme

Source: [feat(identity): the credential provider gets its image and chart, off](https://github.com/corekraft/kore/issues/9533)

## Context

This record refines [The credential provider chart renders only with its flag on, and sets the pod, token and trust settings described here](0483-the-credential-provider-chart-renders-only-with-its-flag-on-and-fixes-its-pod-token-and-trust-settings.md).

That record sets the pod and container security contexts. It also checks the addresses that the provider reads. This record changes two points of it.

First, the pod and the provider container had no seccomp profile. Second, the check of the OpenBao address lowered the address before it tested for `http://`. So, in the local profile with `openbao.allowHttp` true, the chart rendered `HTTP://` with a plain-http path that only the lowercase scheme may use.

## Decision

1. The pod and the provider container each set the seccomp profile `RuntimeDefault`. The other fields of both security contexts stay as the record above states them.
2. The chart reads the URL scheme of each address with case. An address that starts with `HTTP://` or `HTTPS://` fails the render, and the message names the value to set.
3. The plain-http path of the local profile stays. The local profile with `openbao.allowHttp` true renders an OpenBao address that starts with the lowercase `http://`.
4. The flag `credential-provider` stays off in every environment.

## Reasons

- `RuntimeDefault` applies the default seccomp filter of the container runtime to the pod and to the container. Both levels name the profile, so neither depends on the other.
- The other scheme checks of the chart are case-sensitive. The OpenBao check was the one check that lowered the address, so it was the only check that let an uppercase scheme through. Every address must use a lowercase scheme.

## Consequences

- Each render of the chart with the flag on sets the seccomp profile on the pod and the container.
- An operator who writes an uppercase scheme in the OpenBao address gets a render failure that names `credentialProvider.openBaoAddress`.
- A change to point 1 or point 2 needs a new record that replaces this one.
