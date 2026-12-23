# Contract: the worker credential

Status: proposed, built against [request(secrets): the token proxy adds a granted credential outside the sandbox for one worker (request from agent-runtime)](https://github.com/corekraft/kore/issues/8317). It adds no access by itself.

The provider is Secrets. The reader is the credential provider in `apps/credential-provider`, which Identity builds. The credential provider replaces the token proxy as the reader. It runs behind the egress gateway of Agent Substrate, and the gateway asks it for a credential of one worker.

## The credential URI

The gateway asks for a credential with this URI:

`ate-secret://kore/<suborg>/<grant-name>`

The provider accepts one trust domain, one atespace and one actor name, `sandbox-<sandbox UUID>`. It refuses any other value.

The suborg and the grant name are each one DNS label. The provider refuses any other form before it makes a read.

## The worker record check

The provider reads the Grants worker record by the sandbox id. The record gives the worker id, the suborg, the grant names, the end time and the revoke state.

The provider reads the store only when all of these are true:

- The record exists.
- The suborg in the URI is the suborg of the record.
- The grant name in the URI is one of the grant names of the record.
- The end time of the record has not passed.
- The record is not revoked.

The provider runs each check for each request. It keeps no record after the request.

## The store path

The provider reads one value with `read(suborg, grantName)`. The store path is `secret/data/kore-workers/<suborg>/<grant-name>`, and the value is in the field `value`. [A worker credential lives below kore-workers, and the credential provider reads it with its own policy and role beside the kore-suborgs role](../decisions/0325-a-worker-credential-lives-below-kore-workers-and-the-credential-provider-reads-it-with-its-own-policy-and-role-beside-the-kore-suborgs-role.md) sets the layout.

The store returns one of three results. It returns a value, no value, or a store failure.

## The refusals

The provider refuses a request in these cases:

- The URI has another form, or the trust domain, the atespace or the actor name is not accepted.
- The suborg or the grant name is not one DNS label.
- The worker record check fails.
- The store returns no value.
- The store fails. Its causes are these:
  - a status other than success
  - a time limit
  - a redirect
  - an answer that the provider cannot read
  - a value with a control character.

A refused request returns no value.

## No cache

The provider keeps no value and no grant after a request. The value goes only into the outgoing request to the destination that the gateway sets.

No log, file, actor or snapshot holds a value.

## The destination

The provider gets no destination host. The egress policy sets where a credential goes. The platform sets each pair of a URI and a host, and the caller of a start does not set it. So a credential reaches only the host that the egress policy names for its URI.

## The grant name

A name in `shape.secrets` is a grant name. It is also the secret name in the store path. Each workload requests its shape. The decision is [The agent sandbox runs on Kata Cloud Hypervisor, and each workload requests its shape](../../agent-runtime/decisions/0332-the-agent-sandbox-runs-on-kata-cloud-hypervisor-and-each-workload-requests-its-shape.md). A grant name asks for access. It gives no access.

## What stays open

- The rule for grant names waits for agent-runtime and Identity to confirm it.
- How the provider knows which sandbox sends a request is open. The record for it is [docs(agent-runtime): the record of how the token proxy identifies one worker with no secret in the sandbox](https://github.com/corekraft/kore/issues/8319).
- The secrets API returns names and versions only, never a value. See [Build the secrets API in front of OpenBao: a value in the body and a least-role token for each caller, behind a dark flag](https://github.com/corekraft/kore/issues/6369).

## The tests

The tests of the credential provider are not on main, so this contract names none. The contract names a test when the test is on main.
