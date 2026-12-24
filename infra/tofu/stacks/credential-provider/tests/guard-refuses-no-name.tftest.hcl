mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  operator_token = "made-up-operator-token"
  suborgs        = ["alpha-1"]
  vault_address  = "https://openbao.kore-nonprod.example.invalid"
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
