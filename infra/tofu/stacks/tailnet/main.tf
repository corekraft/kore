
provider "tailscale" {}

locals {
  policy = {
    tagOwners = {
      "tag:vps"    = ["autogroup:admin"]
      "tag:agents" = ["autogroup:admin"]
    }

    grants = [
      {
        src = ["autogroup:member"]
        dst = ["*"]
        ip  = ["*"]
      },
    ]

    ssh = [
      {
        action = "accept"
        src    = ["autogroup:member"]
        dst    = ["tag:vps"]
        users  = ["debian"]
      },
      {
        action = "check"
        src    = ["autogroup:member"]
        dst    = ["autogroup:self"]
        users  = ["autogroup:nonroot", "root"]
      },
    ]
  }
}

resource "tailscale_acl" "policy" {
  acl                        = jsonencode(local.policy)
  overwrite_existing_content = true
}

data "tailscale_device" "vps" {
  hostname = "kore-vps"
  wait_for = "60s"
}

data "tailscale_device" "agents" {
  hostname = "kore-agents"
  wait_for = "60s"
}

resource "tailscale_device_tags" "vps" {
  device_id = data.tailscale_device.vps.node_id
  tags      = ["tag:vps"]

  depends_on = [tailscale_acl.policy]
}

resource "tailscale_device_tags" "agents" {
  device_id = data.tailscale_device.agents.node_id
  tags      = ["tag:agents"]

  depends_on = [tailscale_acl.policy]
}

data "tailscale_device" "epyc" {
  hostname = "kore-epyc"
  wait_for = "60s"
}

resource "tailscale_device_tags" "epyc" {
  device_id = data.tailscale_device.epyc.node_id
  tags      = ["tag:vps"]

  depends_on = [tailscale_acl.policy]
}
