variables {
  vault_address      = "http://127.0.0.1:18630"
  kubernetes_ca_cert = "example-ca-certificate"
}

run "database_backups_off_holds_no_signing_mount_key_policy_or_role" {
  command = plan

  assert {
    condition     = length(vault_mount.dump_signing) == 0 && length(vault_transit_secret_backend_key.dump_signing) == 0 && length(vault_policy.dump_signing) == 0 && length(vault_kubernetes_auth_backend_role.dump_signing) == 0
    error_message = "With database-backups off, the stack must hold no signing mount, no signing key, no signing policy and no signing role."
  }
}

run "database_backups_on_holds_one_key_that_never_leaves_the_store" {
  command = plan

  variables {
    database_backups = true
  }

  assert {
    condition     = length(vault_mount.dump_signing) == 1 && vault_mount.dump_signing[0].path == "kore-backup-signing" && vault_mount.dump_signing[0].type == "transit"
    error_message = "The signing mount must be a transit mount named kore-backup-signing."
  }

  assert {
    condition     = vault_transit_secret_backend_key.dump_signing[0].name == "backup-dump" && vault_transit_secret_backend_key.dump_signing[0].type == "ecdsa-p256"
    error_message = "The signing mount must hold one ecdsa-p256 key named backup-dump."
  }

  assert {
    condition     = vault_transit_secret_backend_key.dump_signing[0].exportable == false && vault_transit_secret_backend_key.dump_signing[0].allow_plaintext_backup == false && vault_transit_secret_backend_key.dump_signing[0].deletion_allowed == false
    error_message = "The signing key must refuse export, a plain backup and deletion."
  }
}

run "database_backups_on_policy_permits_only_the_sha2_256_sign_path" {
  command = plan

  variables {
    database_backups = true
  }

  assert {
    condition     = vault_policy.dump_signing[0].policy == "path \"kore-backup-signing/sign/backup-dump/sha2-256\" {\n  capabilities = [\"update\"]\n}\n"
    error_message = "The signing policy must grant update on the sha2-256 sign path of backup-dump and no other path."
  }
}

run "database_backups_on_role_binds_the_backup_job_with_its_own_audience" {
  command = plan

  variables {
    database_backups = true
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.dump_signing[0].role_name == "kore-backup-dump-signing" && vault_kubernetes_auth_backend_role.dump_signing[0].backend == "kubernetes"
    error_message = "The signing role must be named kore-backup-dump-signing on the kubernetes auth mount."
  }

  assert {
    condition     = contains(vault_kubernetes_auth_backend_role.dump_signing[0].bound_service_account_names, "kore-backup-daily") && contains(vault_kubernetes_auth_backend_role.dump_signing[0].bound_service_account_namespaces, "kore-backup")
    error_message = "The signing role must bind only the service account kore-backup-daily in the namespace kore-backup."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.dump_signing[0].audience == "openbao-backup-sign" && length(vault_kubernetes_auth_backend_role.dump_signing[0].token_policies) == 1 && contains(vault_kubernetes_auth_backend_role.dump_signing[0].token_policies, "kore-backup-dump-signing")
    error_message = "The signing role must accept only the audience openbao-backup-sign and grant only the signing policy."
  }

  assert {
    condition     = vault_kubernetes_auth_backend_role.dump_signing[0].token_ttl == 60 && vault_kubernetes_auth_backend_role.dump_signing[0].token_max_ttl == 60 && vault_kubernetes_auth_backend_role.dump_signing[0].token_no_default_policy == true
    error_message = "The signing role must issue 60-second tokens with no default policy."
  }
}

run "database_backups_off_outputs_an_empty_list_of_public_keys" {
  command = plan

  override_resource {
    target = vault_transit_secret_backend_key.dump_signing[0]
    values = {
      keys = [
        { public_key = "example-public-key-of-version-1" },
      ]
    }
  }

  assert {
    condition     = length(output.dump_signing_public_keys) == 0
    error_message = "With database-backups off, the stack must output an empty list of public keys of the signing key."
  }
}

run "database_backups_on_outputs_every_public_key_sorted_whatever_the_provider_order" {
  command = plan

  variables {
    database_backups = true
  }

  override_resource {
    target = vault_transit_secret_backend_key.dump_signing[0]
    values = {
      keys = [
        { public_key = "example-public-key-of-version-3" },
        { public_key = "example-public-key-of-version-1" },
        { public_key = "example-public-key-of-version-2" },
      ]
    }
  }

  assert {
    condition     = output.dump_signing_public_keys == tolist(["example-public-key-of-version-1", "example-public-key-of-version-2", "example-public-key-of-version-3"])
    error_message = "With database-backups on, the stack must output the public key of every key version of backup-dump as a list sorted by text, with no version number, so that git can hold all of them."
  }
}

run "retained_key_with_flag_off_holds_mount_and_key_but_no_role_or_policy" {
  command = plan

  variables {
    database_backups          = false
    dump_signing_key_retained = true
  }

  assert {
    condition     = length(vault_mount.dump_signing) == 1 && length(vault_transit_secret_backend_key.dump_signing) == 1
    error_message = "With dump_signing_key_retained on, the stack must hold the signing mount and its key while database-backups is off."
  }

  assert {
    condition     = length(vault_policy.dump_signing) == 0 && length(vault_kubernetes_auth_backend_role.dump_signing) == 0
    error_message = "With database-backups off, the stack must hold no signing policy and no signing role, whether or not the key is retained."
  }
}

run "retained_key_with_flag_off_outputs_every_public_key_sorted" {
  command = plan

  variables {
    database_backups          = false
    dump_signing_key_retained = true
  }

  override_resource {
    target = vault_transit_secret_backend_key.dump_signing[0]
    values = {
      keys = [
        { public_key = "example-public-key-of-version-2" },
        { public_key = "example-public-key-of-version-1" },
      ]
    }
  }

  assert {
    condition     = output.dump_signing_public_keys == tolist(["example-public-key-of-version-1", "example-public-key-of-version-2"])
    error_message = "With dump_signing_key_retained on and database-backups off, the stack must still output every public key of backup-dump, sorted, because the output follows the key."
  }
}
