mock_provider "vault" {
  mock_data "vault_generic_secret" {
    defaults = {
      data_json = "{\"cluster_name\":\"kore-nonprod\"}"
    }
  }
}

variables {
  suborgs       = ["alpha-1"]
  vault_address = "https://openbao.kore-nonprod.example.invalid"
}

run "plans_against_the_target_that_reports_kore_nonprod" {
  command = plan
}
