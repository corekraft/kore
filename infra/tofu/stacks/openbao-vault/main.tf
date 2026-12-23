provider "vault" {
  address = var.vault_address
}

resource "vault_mount" "secret" {
  path    = "secret"
  type    = "kv"
  options = { version = "2" }

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_auth_backend" "kubernetes" {
  type = "kubernetes"
  path = var.kubernetes_auth_mount

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_kubernetes_auth_backend_config" "kubernetes" {
  backend            = vault_auth_backend.kubernetes.path
  kubernetes_host    = var.kubernetes_host
  kubernetes_ca_cert = var.kubernetes_ca_cert

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_policy" "kore_suborgs" {
  name   = "kore-suborgs"
  policy = templatefile("${path.module}/kore-suborgs-policy.hcl.tftpl", { accessor = vault_auth_backend.kubernetes.accessor })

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

  lifecycle {
    prevent_destroy = true
  }
}
