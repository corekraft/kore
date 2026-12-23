mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  vault_address      = "https://openbao.kore-nonprod.example.invalid"
  kubernetes_host    = "https://kubernetes.default.svc"
  kubernetes_ca_cert = "example-ca-certificate"
}

run "refuses_a_target_that_reports_another_name" {
  command = apply

  override_data {
    target = data.vault_generic_secret.target
    values = {
      data_json = "{\"cluster_name\":\"prod-openbao\"}"
    }
  }

  expect_failures = [data.vault_generic_secret.target]
}

run "refuses_a_target_that_reports_no_name" {
  command = apply

  override_data {
    target = data.vault_generic_secret.target
    values = {
      data_json = "{\"cluster_id\":\"9z8y-made-up\"}"
    }
  }

  expect_failures = [data.vault_generic_secret.target]
}

run "refuses_a_target_that_answers_with_no_data" {
  command = apply

  override_data {
    target = data.vault_generic_secret.target
    values = {
      data_json = "null"
    }
  }

  expect_failures = [data.vault_generic_secret.target]
}
