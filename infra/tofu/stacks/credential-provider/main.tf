provider "vault" {
  address = var.vault_address
}

locals {
  service_account_name      = "credential-provider"
  service_account_namespace = "kore-credential-provider"
  policy_name               = "kore-credential-provider"
  role_name                 = "kore-credential-provider"
  kubernetes_auth_mount     = "kubernetes"
}

resource "terraform_data" "apply_gate" {
  triggers_replace = uuid()

  input = {
    suborgs                   = var.suborgs
    policy_name               = local.policy_name
    role_name                 = local.role_name
    kubernetes_auth_mount     = local.kubernetes_auth_mount
    service_account_name      = local.service_account_name
    service_account_namespace = local.service_account_namespace
  }
}

data "vault_generic_secret" "target" {
  path       = "sys/config/state/sanitized"
  depends_on = [terraform_data.apply_gate]

  lifecycle {
    postcondition {
      condition     = try(jsondecode(self.data_json).cluster_name, "") == var.expected_cluster_name
      error_message = "This stack applies only to the cluster that expected_cluster_name names. The OpenBao that the stack reaches reports the cluster name \"${nonsensitive(try(jsondecode(self.data_json).cluster_name, ""))}\", where the name must be \"${var.expected_cluster_name}\". The stack reads that name through the same client that writes, so the name checked is the name of the OpenBao that the writes reach. Set vault_address to the OpenBao of the cluster that expected_cluster_name names, \"${var.expected_cluster_name}\", and clear VAULT_AGENT_ADDR and the other VAULT_ connection variables. Never set it to prod: prod has no approval for this role.${var.expected_cluster_name == "kore-nonprod" ? " Only the nonprod server config sets that name, and the config must be merged before the first start of the nonprod OpenBao: an OpenBao that started earlier can keep its old name, so initialising it does not help. The wiring is the issue titled \"Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag\", https://github.com/corekraft/kore/issues/6645." : ""}${var.expected_cluster_name == "kore-local" ? " The server config of the local OpenBao must set cluster_name = \"kore-local\" before its first start. An OpenBao that started earlier can keep its old name, so initialising it does not help." : ""}"
    }
  }
}

resource "vault_policy" "credential_provider" {
  name       = local.policy_name
  policy     = templatefile("${path.module}/policy.hcl.tftpl", { suborgs = var.suborgs })
  depends_on = [data.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_kubernetes_auth_backend_role" "credential_provider" {
  backend                          = local.kubernetes_auth_mount
  role_name                        = local.role_name
  bound_service_account_names      = [local.service_account_name]
  bound_service_account_namespaces = [local.service_account_namespace]
  audience                         = "openbao"
  token_policies                   = [vault_policy.credential_provider.name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_num_uses                   = 1
  token_no_default_policy          = true
  depends_on                       = [data.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}
