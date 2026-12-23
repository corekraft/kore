mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  kubernetes_host    = "https://kubernetes.default.svc"
  kubernetes_ca_cert = "example-ca-certificate"
}

run "refuses_a_target_that_reports_another_name" {
  command = apply

  variables {
    vault_address = "https://openbao-another-name.kore-nonprod.example.invalid"
  }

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

  variables {
    vault_address = "https://openbao-no-name.kore-nonprod.example.invalid"
  }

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

  variables {
    vault_address = "https://openbao-no-data.kore-nonprod.example.invalid"
  }

  override_data {
    target = data.vault_generic_secret.target
    values = {
      data_json = "null"
    }
  }

  expect_failures = [data.vault_generic_secret.target]
}
