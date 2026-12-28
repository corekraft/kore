variables {
  kubernetes_ca_cert    = "example-ca-certificate"
  expected_cluster_name = "kore-nonprod"
}

run "refuses_a_target_that_reports_another_name" {
  command = plan

  variables {
    vault_address = "http://127.0.0.1:18631"
  }

  expect_failures = [ephemeral.vault_generic_secret.target]
}

run "refuses_a_target_that_reports_no_name" {
  command = plan

  variables {
    vault_address = "http://127.0.0.1:18632"
  }

  expect_failures = [ephemeral.vault_generic_secret.target]
}

run "refuses_a_target_that_answers_with_no_data" {
  command = plan

  variables {
    vault_address = "http://127.0.0.1:18633"
  }

  expect_failures = [ephemeral.vault_generic_secret.target]
}

run "accepts_a_target_that_reports_kore_local_when_kore_local_is_expected" {
  command = plan

  variables {
    expected_cluster_name = "kore-local"
    vault_address         = "http://127.0.0.1:18635"
  }

  assert {
    condition     = vault_mount.suborgs.path == "kore-suborgs"
    error_message = "A target that reports kore-local, when kore-local is expected, must pass the target gate and plan the kore-suborgs mount."
  }
}

run "refuses_a_target_that_reports_kore_nonprod_when_kore_local_is_expected" {
  command = plan

  variables {
    expected_cluster_name = "kore-local"
    vault_address         = "http://127.0.0.1:18630"
  }

  expect_failures = [ephemeral.vault_generic_secret.target]
}
