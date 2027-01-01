provider "vault" {
  address = var.vault_address
}

locals {
  kubernetes_auth_mount    = "kubernetes"
  kubernetes_host          = "https://kubernetes.default.svc"
  reader_service_account   = "kore-secret-reader"
  snapshot_namespace       = "kore-backup"
  snapshot_service_account = "kore-backup-openbao-snapshot"
  dump_signing_namespace   = "kore-backup"
  dump_signing_service     = "kore-backup-daily"
  dump_signing_key_held    = var.database_backups || var.dump_signing_key_retained
}

ephemeral "vault_generic_secret" "target" {
  path = "sys/config/state/sanitized"

  lifecycle {
    postcondition {
      condition     = try(jsondecode(self.data_json).cluster_name, "") == var.expected_cluster_name
      error_message = "This stack applies only to the cluster that expected_cluster_name names. The OpenBao at vault_address reports a cluster name other than \"${var.expected_cluster_name}\", or no name at all. The stack reads that name through the same client that writes, so the name checked is the name of the OpenBao that the writes reach. Set vault_address to the OpenBao of the cluster that expected_cluster_name names, \"${var.expected_cluster_name}\", and clear VAULT_AGENT_ADDR and the other VAULT_ connection variables. Never point it at prod.${var.expected_cluster_name == "kore-nonprod" ? " Only the nonprod server config sets that name, and the config must be merged before the first start of the nonprod OpenBao: an OpenBao that started earlier can keep its old name, so initialising it does not help. The wiring is the issue titled \"Wire the OpenBao memory-only seal into the nonprod and prod overlays, behind the openbao flag\", https://github.com/corekraft/kore/issues/6645." : ""}${var.expected_cluster_name == "kore-local" ? " The server config of the local OpenBao must set cluster_name = \"kore-local\" before its first start. An OpenBao that started earlier can keep its old name, so initialising it does not help." : ""}"
    }
  }
}

resource "vault_mount" "secret" {
  path       = "secret"
  type       = "kv"
  options    = { version = "2" }
  depends_on = [ephemeral.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_mount" "suborgs" {
  path       = "kore-suborgs"
  type       = "kv"
  options    = { version = "2" }
  depends_on = [ephemeral.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_auth_backend" "kubernetes" {
  type       = "kubernetes"
  path       = local.kubernetes_auth_mount
  depends_on = [ephemeral.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_kubernetes_auth_backend_config" "kubernetes" {
  backend            = vault_auth_backend.kubernetes.path
  kubernetes_host    = local.kubernetes_host
  kubernetes_ca_cert = var.kubernetes_ca_cert
  depends_on         = [ephemeral.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_policy" "kore_suborgs" {
  name       = "kore-suborgs"
  policy     = templatefile("${path.module}/kore-suborgs-policy.hcl.tftpl", { accessor = vault_auth_backend.kubernetes.accessor })
  depends_on = [ephemeral.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_kubernetes_auth_backend_role" "kore_suborgs" {
  backend                          = vault_auth_backend.kubernetes.path
  role_name                        = "kore-suborgs"
  bound_service_account_names      = [local.reader_service_account]
  bound_service_account_namespaces = ["*"]
  audience                         = "openbao"
  token_policies                   = [vault_policy.kore_suborgs.name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [ephemeral.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_policy" "openbao_snapshot" {
  name       = "kore-openbao-snapshot"
  policy     = file("${path.module}/openbao-snapshot-policy.hcl")
  depends_on = [ephemeral.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "openbao_snapshot" {
  backend                          = vault_auth_backend.kubernetes.path
  role_name                        = "kore-openbao-snapshot"
  bound_service_account_names      = [local.snapshot_service_account]
  bound_service_account_namespaces = [local.snapshot_namespace]
  audience                         = "openbao"
  token_policies                   = [vault_policy.openbao_snapshot.name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [ephemeral.vault_generic_secret.target]
}

resource "vault_policy" "signin_test_job" {
  name       = "kore-signin-test-job"
  policy     = file("${path.module}/signin-test-job-policy.hcl")
  depends_on = [ephemeral.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "signin_test_job" {
  backend                          = vault_auth_backend.kubernetes.path
  role_name                        = "kore-signin-test-job"
  bound_service_account_names      = ["signin-test-job"]
  bound_service_account_namespaces = ["kore-signin-test"]
  audience                         = "openbao"
  token_policies                   = [vault_policy.signin_test_job.name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [ephemeral.vault_generic_secret.target]
}

resource "vault_policy" "signin_test_sweeper" {
  name       = "kore-signin-test-sweeper"
  policy     = file("${path.module}/signin-test-sweeper-policy.hcl")
  depends_on = [ephemeral.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "signin_test_sweeper" {
  backend                          = vault_auth_backend.kubernetes.path
  role_name                        = "kore-signin-test-sweeper"
  bound_service_account_names      = ["signin-test-sweeper"]
  bound_service_account_namespaces = ["kore-signin-test"]
  audience                         = "openbao"
  token_policies                   = [vault_policy.signin_test_sweeper.name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [ephemeral.vault_generic_secret.target]
}

resource "vault_mount" "dump_signing" {
  count       = local.dump_signing_key_held ? 1 : 0
  path        = "kore-backup-signing"
  type        = "transit"
  description = "Signs the SHA-256 digest of each database dump for the backup job. Its one key never leaves the store."
  depends_on  = [ephemeral.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_transit_secret_backend_key" "dump_signing" {
  count                  = local.dump_signing_key_held ? 1 : 0
  backend                = vault_mount.dump_signing[0].path
  name                   = "backup-dump"
  type                   = "ecdsa-p256"
  exportable             = false
  allow_plaintext_backup = false
  deletion_allowed       = false
  depends_on             = [ephemeral.vault_generic_secret.target]

  lifecycle {
    prevent_destroy = true
  }
}

resource "vault_policy" "dump_signing" {
  count      = var.database_backups ? 1 : 0
  name       = "kore-backup-dump-signing"
  policy     = file("${path.module}/dump-signing-policy.hcl")
  depends_on = [ephemeral.vault_generic_secret.target]
}

resource "vault_kubernetes_auth_backend_role" "dump_signing" {
  count                            = var.database_backups ? 1 : 0
  backend                          = vault_auth_backend.kubernetes.path
  role_name                        = "kore-backup-dump-signing"
  bound_service_account_names      = [local.dump_signing_service]
  bound_service_account_namespaces = [local.dump_signing_namespace]
  audience                         = "openbao-backup-sign"
  token_policies                   = [vault_policy.dump_signing[0].name]
  token_ttl                        = 60
  token_max_ttl                    = 60
  token_no_default_policy          = true
  depends_on                       = [ephemeral.vault_generic_secret.target]
}
