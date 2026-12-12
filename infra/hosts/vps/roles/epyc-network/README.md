# epyc-network

Writes the kore-epyc host firewall from `templates/nftables.conf.j2` and loads it
behind a rollback timer.

## Public ports

The rule that accepts public TCP 80 and 443 sits behind `epyc_network_public_ports_flag`.
The flag reads the prod overlay's `epyc-public-ports` feature, which is `false`, so with
the flag off the firewall renders no rule for those ports.

With the flag on, the firewall accepts public TCP 80 and 443 on the public interface, and
adds no DNAT or forward rule. Routing those ports to the prod VM belongs to the
`epyc-ingress` role, which another ticket covers.

The flag-on render refuses until `epyc_network_public_interface` names the host's public
interface. The variable has no default, so set it in the play or with `-e`.

The render spec is `infra/hosts/vps/test/render-epyc-firewall.yaml`, and the integration
spec that runs it is `tools/kore/integration/config/vps-epyc-public-ports.spec.ts`.

## Owner steps

The owner takes these steps. The role does not take them, and the flag stays off until
they are done.

1. Give kore-epyc a public IPv4 address.
2. Open TCP 80 and 443 to that address at the provider firewall.
3. Create the Cloudflare DNS record for the public name, pointing at that address.
4. Create the Cloudflare token that the record needs.
5. Set `epyc_network_public_interface` to the name of the host's public interface.
   Turning `epyc_network_public_ports_flag` on is not part of this change.
