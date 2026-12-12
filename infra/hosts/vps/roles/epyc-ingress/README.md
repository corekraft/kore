# epyc-ingress

Runs HAProxy on kore-epyc to pass public TCP 80 and 443 to the Gateway of each
cluster by name. The host ends no TLS and holds no key: each cluster ends its own
TLS, so the proxy only reads the name and forwards the stream.

## Proxy flag

`epyc_ingress_proxy` gates every task of the role and defaults to `false`. The
kore-epyc play reads the prod overlay's `epyc-ingress-proxy` feature into it.
With the flag off, the role installs nothing, writes no config and starts no unit.

With the flag on, the role installs HAProxy at the pinned Debian package version
`epyc_ingress_package_version`, holds the package, writes the config and starts the
unit.

## Routing

- `epyc_ingress_routes` maps each public host name to a cluster, such as
  `{host: <name>, cluster: kore-prod}`.
- TCP 443 is read by its SNI name, and each name goes to that cluster's HTTPS node port.
- TCP 80 is read by its Host header, and each name goes to that cluster's HTTP node port.
- `epyc_ingress_node_ports` gives the HTTP and HTTPS node port of each cluster. Both
  `kore-prod` and `kore-nonprod` are required.
- Each cluster's address comes from the VM list in the `epyc-vms` role.

## Refusals

The render refuses, and names the variable to set, when:

- `epyc_ingress_public_interface` is unset. The proxy binds only that interface.
- a cluster has no HTTP or HTTPS node port in `epyc_ingress_node_ports`.

## Owner steps

The role does not take these steps. The flag stays off until they are done.

1. Confirm the public address of kore-epyc at the provider.
2. Open TCP 80 and 443 to that address at the provider firewall.
3. Give each cluster's cert-manager its DNS-01 token by the usual secret path.
4. Create the Cloudflare records for the chosen names, after the flag is on and proven.

The host firewall accepts TCP 80 and 443 on the public interface in the `epyc-network`
role. This role depends on that rule, so the flag stays off until that rule is merged.

The render spec is `infra/hosts/vps/test/render-epyc-ingress.yaml`, and the integration
spec that runs it is `tools/kore/integration/config/vps-epyc-ingress.spec.ts`.
