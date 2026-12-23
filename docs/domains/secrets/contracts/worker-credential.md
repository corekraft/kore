# Contract: the worker credential

Status: proposed, built against [request(secrets): the token proxy adds a granted credential outside the sandbox for one worker (request from agent-runtime)](https://github.com/corekraft/kore/issues/8317). It adds no access by itself.

The provider is Secrets. The reader is the credential provider in `apps/credential-provider`, which Identity builds. The credential provider replaces the token proxy as the reader. The egress gateway of Agent Substrate asks the provider for a credential of one worker.

## The credential URI

The gateway sends the URI `ate-secret://kore/<suborg>/<grant-name>`.

The provider refuses a URI that has another scheme, host, port, user data, query, fragment, encoding or path. It refuses a URI that is longer than 1024 characters. The suborg and the grant name must each be one DNS label: lowercase letters, digits and hyphens, at most 63 characters.

## The actor

The actor is `spiffe://substrate-actor.local/actor/<atespace>/sandbox-<sandbox-id>`. The atespace must be the atespace that the provider serves. The sandbox ID must be one DNS label. The provider refuses any other actor.

## The worker record check

The provider finds the worker record by the sandbox ID, through the grants port. The record gives the worker identity ID, the suborg, the grant names, the end time and the revoke state.

The provider refuses the request when:

- No record holds the sandbox ID.
- The record names a revoke.
- The clock has reached the end time of the record.
- The suborg in the URI is not the suborg of the record.
- The grant name in the URI is not one of the grant names of the record.

The provider runs each check for each request.

## The store path

The store path is `secret/data/kore-workers/<suborg>/<grant-name>`, in the field `value`. The credential provider (`apps/credential-provider`) reads it with the read capability only. [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](../decisions/0351-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md) sets the layout.

## The store read

The provider reads one value with `read(suborg, grantName)`. The store path is `secret/data/kore-workers/<suborg>/<grant-name>`, in the field `value`. The adapter that makes this path is not on main.

The provider refuses the request when the store holds no value.

The provider reports the request as unavailable when:

- The store fails, or it does not answer in time.
- The value is empty.
- The value holds a carriage return or a line feed.

A refused request and an unavailable request both return no value.

## No cache

The provider keeps no value after a request. The value goes only into the outgoing request. The provider keeps no grant either. It reads the worker record for each request.

## The log

The provider writes one log line for each request. The line names the sandbox ID, the worker identity ID, the suborg, the grant name and the decision. A refusal or an unavailable answer also names its reason and its fix. The line holds no value.

## The destination

The provider gets no destination host. The egress policy sets where a credential goes. The platform sets each pair of a URI and a host, and the caller of a start does not set it.

## The grant name

A name in `shape.secrets` is a grant name. It is also the secret name in the store path. Each workload requests its shape. The decision is [The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](../../agent-runtime/decisions/0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md). A grant name asks for access. It gives no access.

## What stays open

- The store adapter is not on main. Its path and its settings are open until it is on main.
- The rule for grant names waits for agent-runtime and Identity to confirm it.
- How the sandbox's actor identity reaches the provider is open. The record for it is [docs(agent-runtime): the record of how the token proxy identifies one worker with no secret in the sandbox](https://github.com/corekraft/kore/issues/8319).
- The secrets API returns names and versions only, never a value. See [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369).

## The tests

The tests of the credential provider are in `apps/credential-provider/src/test/kotlin/dev/kore/credentialprovider/CredentialProviderTest.kt`. They prove these:

- The provider answers the value to a worker that holds the grant, and writes no value to the log.
- The provider refuses a second actor that holds no grant.
- The provider refuses the first actor after a revoke.
- The provider refuses a URI that names another suborg.
- The provider does not read the store for a refused fetch.
- The provider keeps the value out of the log when the store fails.
- The provider reports an empty value, or a value with a line break, as unavailable.
- The provider refuses a URI or an actor of another form.
- The provider refuses a URI longer than 1024 characters, and reads no store.
- The provider refuses a granted name whose store holds no value.
- The provider refuses a sandbox ID that is not a valid name, and its log holds no sandbox ID from it.
- The provider stops at start when its atespace is not a valid name.
