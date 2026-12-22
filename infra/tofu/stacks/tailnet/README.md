# Tailnet stack

The tailnet's access policy and the tags of the kore machines
([The VPS host is converged by an Ansible playbook in the repository](../../../../docs/domains/host-node/decisions/0141-the-vps-host-is-converged-by-an-ansible-playbook-in-the-repository.md):
OpenTofu owns account-level state).

- `kore-epyc` is `tag:vps`.
- People reach every device, and Tailscale SSH reaches each `tag:vps` machine
  as `debian`.
- Tagged machines have no grant, so a tagged machine cannot reach a person's
  devices.

A person applies it from their own machine; CI only validates it offline
(`mise run validate-tofu`). It declares no backend: the state stays here,
gitignored, and holds no secret because the stack creates no auth keys.

```sh
cd infra/tofu/stacks/tailnet
export TAILSCALE_API_KEY=...   # an access token with a short expiry, never a file
tofu init
tofu plan     # the first plan replaces the tailnet's default policy
tofu apply
```

Tagging a device detaches it from the person who signed it in, and Tailscale
turns off key expiry for tagged devices.

The two `removed` blocks in `main.tf` make the next apply forget
`tailscale_device_tags.vps` and `tailscale_device_tags.agents` without
destroying them. A destroy would call the API to empty the tags of a machine
that may still be registered, so no state command is needed.

Before the next apply of the removal:

1. Run `tofu plan`. Expect one in-place change to the access policy that
   drops the owner of the agents tag, and a forget of each of the two tag
   resources, with no destroy. Stop on anything else.
2. Check the tailnet admin console for the two machines that this stack no
   longer reads. A forget removes only the tag resource from state. Removing
   a registered machine is a person's act.
3. Run `tofu apply`.
