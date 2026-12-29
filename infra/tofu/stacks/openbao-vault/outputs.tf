output "dump_signing_public_keys" {
  description = "The public keys of all versions of the signing key backup-dump. The value is a list of strings, one PEM public key for each key version, sorted by the text of each key. It holds no version number. A restore accepts a signature that one listed key verifies. A person with the right to apply copies the list into a reviewed pull request, and the restore reads it from git. It follows the key, not the flag: it is non-empty while the store holds the key, which is while database-backups or dump_signing_key_retained is true, and it is an empty list while neither is true."
  value       = local.dump_signing_key_held ? sort([for key in vault_transit_secret_backend_key.dump_signing[0].keys : key.public_key]) : []
}
