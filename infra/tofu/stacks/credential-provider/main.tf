provider "vault" {}

resource "vault_policy" "credential_provider" {
  name   = var.policy_name
  policy = templatefile("${path.module}/policy.hcl.tftpl", { suborgs = var.suborgs })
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
}
