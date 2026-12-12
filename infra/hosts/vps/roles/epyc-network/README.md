# epyc-network

Writes the kore-epyc host firewall from `templates/nftables.conf.j2` and loads it
behind a rollback timer.

## Public ports

The rules that publish the Gateway's public ports sit behind
`epyc_network_public_ports_flag`. The flag defaults to `false`, and with it off the
firewall renders no rule for those ports.

With the flag on, the firewall:

- accepts public TCP 80 and 443 on the public interface;
- sends public TCP 80 to the prod VM's Gateway node port, `epyc_network_public_http_node_port`,
  and public TCP 443 to `epyc_network_public_https_node_port`. Both node ports match the
  `externalGateway` values of the vps overlay;
- forwards only the connections that the DNAT rule has rewritten, and only to the
  prod VM's bridge.

The nonprod VM gets no public rule. Its rules wait until the owner gives it a public name.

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
   Turning `epyc_network_public_ports_flag` on is not part of this change. Its activation
   path is an open question for the owner, and the flag stays `false` until that question is answered.
