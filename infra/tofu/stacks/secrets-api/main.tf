provider "vault" {
  address = var.vault_address
}

locals {
  kore_nonprod_cluster_name = "kore-nonprod"
  kubernetes_auth_mount     = "kubernetes"
}

resource "terraform_data" "apply_gate" {
  triggers_replace = uuid()

  input = {
    suborgs = var.suborgs
  }
}

data "vault_generic_secret" "target" {
  path       = "sys/config/state/sanitized"
  depends_on = [terraform_data.apply_gate]

  lifecycle {
    postcondition {
      condition     = try(jsondecode(self.data_json).cluster_name, "") == local.kore_nonprod_cluster_name
      error_message = "This stack applies only to kore-nonprod. The OpenBao at vault_address reports the cluster name \"${nonsensitive(try(jsondecode(self.data_json).cluster_name, ""))}\", where the name must be \"${local.kore_nonprod_cluster_name}\". The stack reads that name through the same client that writes, so the name checked is the name of the OpenBao that the writes reach. Only the nonprod server config sets that name, and the config must be merged before the first start of the nonprod OpenBao: an OpenBao that started earlier can keep its old name, so initialising it does not help. The wiring is the issue titled \"Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag\", https://github.com/corekraft/kore/issues/6645. Set vault_address to the OpenBao of kore-nonprod, and clear VAULT_AGENT_ADDR and the other VAULT_ connection variables. Never point it at prod."
    }
  }
}

resource "vault_policy" "secrets_api" {
  for_each   = toset(var.suborgs)
  name       = "secrets-api-${each.key}"
  policy     = templatefile("${path.module}/secrets-api-policy.hcl.tftpl", { suborg = each.key })
  depends_on = [data.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "secrets_api" {
  for_each                         = toset(var.suborgs)
  backend                          = local.kubernetes_auth_mount
  role_name                        = "secrets-api-${each.key}"
  bound_service_account_names      = [var.service_account_name]
  bound_service_account_namespaces = [var.service_account_namespace]
  audience                         = "openbao"
  token_policies                   = [vault_policy.secrets_api[each.key].name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [data.vault_generic_secret.target]
}

resource "vault_policy" "secrets_api_removal" {
  for_each   = toset(var.suborgs)
  name       = "secrets-api-removal-${each.key}"
  policy     = templatefile("${path.module}/secrets-api-removal-policy.hcl.tftpl", { suborg = each.key })
  depends_on = [data.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "secrets_api_removal" {
  for_each                         = toset(var.suborgs)
  backend                          = local.kubernetes_auth_mount
  role_name                        = "secrets-api-removal-${each.key}"
  bound_service_account_names      = [var.service_account_name]
  bound_service_account_namespaces = [var.service_account_namespace]
  audience                         = "openbao-real-values"
  token_policies                   = [vault_policy.secrets_api_removal[each.key].name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [data.vault_generic_secret.target]
}

resource "vault_policy" "secrets_api_credentials" {
  for_each   = toset(var.suborgs)
  name       = "secrets-api-credentials-${each.key}"
  policy     = templatefile("${path.module}/secrets-api-credentials-policy.hcl.tftpl", { suborg = each.key })
  depends_on = [data.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "secrets_api_credentials" {
  for_each                         = toset(var.suborgs)
  backend                          = local.kubernetes_auth_mount
  role_name                        = "secrets-api-credentials-${each.key}"
  bound_service_account_names      = [var.service_account_name]
  bound_service_account_namespaces = [var.service_account_namespace]
  audience                         = "openbao-real-values"
  token_policies                   = [vault_policy.secrets_api_credentials[each.key].name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [data.vault_generic_secret.target]
}

resource "vault_policy" "secrets_api_workers" {
  for_each   = toset(var.suborgs)
  name       = "secrets-api-workers-${each.key}"
  policy     = templatefile("${path.module}/worker-policy.hcl.tftpl", { suborg = each.key })
  depends_on = [data.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "secrets_api_workers" {
  for_each                         = toset(var.suborgs)
  backend                          = local.kubernetes_auth_mount
  role_name                        = "secrets-api-workers-${each.key}"
  bound_service_account_names      = [var.service_account_name]
  bound_service_account_namespaces = [var.service_account_namespace]
  audience                         = "openbao"
  token_policies                   = [vault_policy.secrets_api_workers[each.key].name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [data.vault_generic_secret.target]
}
