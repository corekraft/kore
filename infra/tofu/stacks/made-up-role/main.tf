provider "vault" {
  address = var.vault_address
}

locals {
  service_account_name      = "made-up-payments"
  service_account_namespace = "kore-made-up"
  policy_name               = var.made_up_value
  role_name                 = var.made_up_value
  kubernetes_auth_mount     = "kubernetes"
}

data "vault_generic_secret" "target" {
  path = "sys/config/state/sanitized"

  lifecycle {
    postcondition {
      condition     = try(jsondecode(self.data_json).cluster_name, "") == var.expected_cluster_name
      error_message = "This stack applies only to the local cluster. The OpenBao at vault_address reports the cluster name \"${nonsensitive(try(jsondecode(self.data_json).cluster_name, ""))}\", where the name must be \"${var.expected_cluster_name}\". Set vault_address to the local OpenBao and clear VAULT_AGENT_ADDR and the other VAULT_ connection variables."
    }
  }
}

resource "vault_policy" "made_up" {
  name       = local.policy_name
  policy     = templatefile("${path.module}/policy.hcl.tftpl", { suborgs = var.suborgs, made_up_value = var.made_up_value })
  depends_on = [data.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "made_up" {
  backend                          = local.kubernetes_auth_mount
  role_name                        = local.role_name
  bound_service_account_names      = [local.service_account_name]
  bound_service_account_namespaces = [local.service_account_namespace]
  audience                         = "openbao"
  token_policies                   = [vault_policy.made_up.name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_num_uses                   = 1
  token_no_default_policy          = true
  depends_on                       = [data.vault_generic_secret.target]
}
