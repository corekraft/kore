# epyc-ingress

Runs HAProxy on kore-epyc to pass public TCP 443 to the Gateway of each cluster by
name. The host ends no TLS and holds no key: each cluster ends its own TLS, so the
proxy only reads the name and forwards the stream. Public TCP 80 is refused, not
listened on.

## Proxy flag

`epyc_ingress_proxy` gates every task of the role and defaults to `false`. The
kore-epyc play reads the prod overlay's `epyc-ingress-proxy` feature into it.
With the flag off, the role installs nothing, writes no config and starts no unit.

With the flag on, the role installs HAProxy at the pinned Debian package version
`epyc_ingress_package_version`, holds the package, writes the config and starts the
unit.

## Routing

- `epyc_ingress_sni_routes` is an ordered list of entries `{match, name, cluster}`.
  `match` is `exact` for one public host name, or `suffix` for every name under a
  domain, matched on a dot boundary. The first entry that matches wins, so the longer
  names come first. A new name is a data change to this list.
- The `suffix` entries route only while the flag `epyc-ingress-sni-routes` is true, which
  the play passes as `epyc_ingress_sni_routes_flag`. While it is false, only the `exact`
  entries route.
- TCP 443 is read by its SNI name, and each matched name goes to that cluster's HTTPS
  node port.
- A name matching no entry gets no route, so its connection closes.
- `epyc_ingress_node_ports` gives the HTTPS node port of each cluster. Both
  `kore-prod` and `kore-nonprod` are required.
- Each cluster's address comes from the VM list in the `epyc-vms` role.

## Refusals

The render refuses, and names the variable to set, when:

- `epyc_ingress_public_interface` is unset. The proxy binds only that interface.
- a cluster has no HTTPS node port in `epyc_ingress_node_ports`.

## Owner steps

The role does not take these steps. The flag stays off until they are done.

1. Confirm the public address of kore-epyc at the provider.
2. Open TCP 443 to that address at the provider firewall.
3. Give each cluster's cert-manager its DNS-01 token by the usual secret path.
4. Create the Cloudflare records for the chosen names, after the flag is on and proven.

The host firewall must accept TCP 443 on the public interface in the `epyc-network`
role. This role depends on that rule, so the flag stays off until that rule is merged.

The render spec is `infra/hosts/vps/test/render-epyc-ingress.yaml`, and the integration
spec that runs it is `tools/kore/integration/config/vps-epyc-ingress.spec.ts`.
