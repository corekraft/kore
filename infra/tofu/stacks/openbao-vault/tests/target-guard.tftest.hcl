variables {
  kubernetes_host    = "https://kubernetes.default.svc"
  kubernetes_ca_cert = "example-ca-certificate"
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
