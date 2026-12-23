provider "vault" {
  address = var.vault_address
}

locals {
  kore_nonprod_cluster_name = "kore-nonprod"
}

data "http" "target" {
  url = "${var.vault_address}/v1/sys/health"

  lifecycle {
    postcondition {
      condition     = self.status_code == 200 && try(jsondecode(self.response_body).cluster_name, "") == local.kore_nonprod_cluster_name
      error_message = "This stack applies only to kore-nonprod. The OpenBao at vault_address answered with HTTP status ${self.status_code} and reports the cluster name \"${try(jsondecode(self.response_body).cluster_name, "")}\", where the name must be \"${local.kore_nonprod_cluster_name}\". Only the nonprod server config sets that name, and the config must be merged before the first start of the nonprod OpenBao: an OpenBao that started earlier can keep its old name, so initialising it does not help. The wiring is the issue titled \"Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag\", https://github.com/corekraft/kore/issues/6645. Set vault_address to the OpenBao of kore-nonprod. Never set it to prod: prod has no approval for this role."
    }
  }
}

resource "vault_policy" "credential_provider" {
  name       = var.policy_name
  policy     = templatefile("${path.module}/policy.hcl.tftpl", { suborgs = var.suborgs })
  depends_on = [data.http.target]
}

resource "vault_kubernetes_auth_backend_role" "credential_provider" {
  backend                          = var.kubernetes_auth_mount
  role_name                        = var.role_name
  bound_service_account_names      = [var.service_account_name]
  bound_service_account_namespaces = [var.service_account_namespace]
  audience                         = "openbao"
  token_policies                   = [vault_policy.credential_provider.name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_num_uses                   = 1
  token_no_default_policy          = true
  depends_on                       = [data.http.target]
}
