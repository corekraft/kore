provider "vault" {
  address = var.vault_address
}

locals {
  kore_nonprod_cluster_name = "kore-nonprod"
}

resource "terraform_data" "apply_gate" {
  triggers_replace = {
    vault_address         = var.vault_address
    kubernetes_host       = var.kubernetes_host
    kubernetes_ca_sha256  = sha256(var.kubernetes_ca_cert)
    kubernetes_auth_mount = var.kubernetes_auth_mount
    service_account_name  = var.service_account_name
    stack_sha256          = filesha256("${path.module}/main.tf")
    policy_sha256         = filesha256("${path.module}/kore-suborgs-policy.hcl.tftpl")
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

resource "vault_mount" "secret" {
  path       = "secret"
  type       = "kv"
  options    = { version = "2" }
  depends_on = [data.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_auth_backend" "kubernetes" {
  type       = "kubernetes"
  path       = var.kubernetes_auth_mount
  depends_on = [data.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_kubernetes_auth_backend_config" "kubernetes" {
  backend            = vault_auth_backend.kubernetes.path
  kubernetes_host    = var.kubernetes_host
  kubernetes_ca_cert = var.kubernetes_ca_cert
  depends_on         = [data.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_policy" "kore_suborgs" {
  name       = "kore-suborgs"
  policy     = templatefile("${path.module}/kore-suborgs-policy.hcl.tftpl", { accessor = vault_auth_backend.kubernetes.accessor })
  depends_on = [data.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_kubernetes_auth_backend_role" "kore_suborgs" {
  backend                          = vault_auth_backend.kubernetes.path
  role_name                        = "kore-suborgs"
  bound_service_account_names      = [var.service_account_name]
  bound_service_account_namespaces = ["*"]
  audience                         = "openbao"
  token_policies                   = [vault_policy.kore_suborgs.name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [data.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}
