variables {
  vault_address      = "http://127.0.0.1:18630"
  kubernetes_ca_cert = "example-ca-certificate"
}

run "flag_off_holds_no_snapshot_policy_or_role" {
  command = plan

  assert {
    condition     = length(vault_policy.openbao_snapshot) == 0 && length(vault_kubernetes_auth_backend_role.openbao_snapshot) == 0
    error_message = "With openbao-snapshots off, the stack must hold no snapshot policy and no snapshot role."
  }
}

run "flag_on_holds_one_read_policy_and_one_role" {
  command = plan

  variables {
    openbao_snapshots = true
  }

  assert {
    condition     = vault_policy.openbao_snapshot[0].policy == "path \"sys/storage/raft/snapshot\" {\n  capabilities = [\"read\"]\n}\n"
    error_message = "The snapshot policy must grant read on sys/storage/raft/snapshot and no other path."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.openbao_snapshot[0].role_name == "kore-openbao-snapshot" && vault_kubernetes_auth_backend_role.openbao_snapshot[0].backend == "kubernetes"
    error_message = "The snapshot role must be named kore-openbao-snapshot on the kubernetes auth mount."
  }
}
