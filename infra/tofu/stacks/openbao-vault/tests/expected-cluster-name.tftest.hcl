variables {
  kubernetes_ca_cert = "example-ca-certificate"
  vault_address      = "http://127.0.0.1:18634"
}

run "refuses_a_name_that_is_prod" {
  command = plan

  variables {
    expected_cluster_name = "kore-prod"
  }

  expect_failures = [var.expected_cluster_name]
}

run "refuses_a_name_that_is_vps" {
  command = plan

  variables {
    expected_cluster_name = "kore-vps"
  }

  expect_failures = [var.expected_cluster_name]
}

run "refuses_an_empty_name" {
  command = plan

  variables {
    expected_cluster_name = ""
  }

  expect_failures = [var.expected_cluster_name]
}

run "refuses_a_name_that_is_not_one_of_the_two" {
  command = plan

  variables {
    expected_cluster_name = "kore-other"
  }

  expect_failures = [var.expected_cluster_name]
}
