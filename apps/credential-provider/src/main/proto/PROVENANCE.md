# Provenance of the credential provider protobuf

The file `substrate/credprovider/v1/credential_provider.proto` takes its contract from [the credential provider serves FetchSecret over mutual TLS, off by default](https://github.com/corekraft/kore/issues/8390). The contract names the package `substrate.credprovider.v1`, the service `CredentialProvider`, the rpc `FetchSecret`, and the field numbers of both messages.

No upstream file or release of that contract is in this repository, so no upstream commit or version is pinned here. Open: the owner of the Identity domain names the upstream file and its commit, if one exists, and this record gets that name.
