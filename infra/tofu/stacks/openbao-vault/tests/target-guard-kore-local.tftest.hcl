variables {
  kubernetes_ca_cert = "example-ca-certificate"
}

run "applies_to_a_target_that_reports_kore_local" {
  command = apply

  variables {
    vault_address         = "http://127.0.0.1:18635"
    expected_cluster_name = "kore-local"
  }
}

run "refuses_kore_local_against_a_target_that_reports_kore_nonprod" {
  command = plan

  variables {
    vault_address         = "http://127.0.0.1:18630"
    expected_cluster_name = "kore-local"
  }

  expect_failures = [ephemeral.vault_generic_secret.target]
}
