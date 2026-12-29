mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  suborgs               = ["alpha-1"]
  vault_address         = "https://openbao.kore-nonprod.example.invalid"
  expected_cluster_name = "kore-nonprod"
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
