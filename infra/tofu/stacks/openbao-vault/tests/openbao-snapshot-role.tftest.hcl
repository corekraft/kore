variables {
  vault_address         = "http://127.0.0.1:18630"
  expected_cluster_name = "kore-nonprod"
  kubernetes_ca_cert    = "example-ca-certificate"
}

run "the_snapshot_policy_and_role_are_made_with_no_flag_set" {
  command = plan

  assert {
    condition     = vault_policy.openbao_snapshot.policy == "path \"sys/storage/raft/snapshot\" {\n  capabilities = [\"read\"]\n}\n"
    error_message = "The snapshot policy must grant read on sys/storage/raft/snapshot and no other path."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.openbao_snapshot.role_name == "kore-openbao-snapshot" && vault_kubernetes_auth_backend_role.openbao_snapshot.backend == "kubernetes"
    error_message = "The snapshot role must be named kore-openbao-snapshot on the kubernetes auth mount."
  }
}
